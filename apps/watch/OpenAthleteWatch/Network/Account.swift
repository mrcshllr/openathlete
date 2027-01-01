import Foundation
import Observation

enum ServerError: LocalizedError {
  case notSignedIn
  case badServer
  case status(Int)

  var errorDescription: String? {
    switch self {
    case .notSignedIn: return "Nicht angemeldet"
    case .badServer: return "Server-Adresse ungültig"
    case .status(401): return "E-Mail oder Passwort falsch"
    case .status(405): return "Server-Adresse stimmt nicht: Sie endet meist auf /api"
    case .status(let code): return "Server antwortet \(code)"
    }
  }
}

/// The athlete's account on their OpenAthlete server: sign-in, the day's
/// sessions and zones (kept for a ride without network), and the sport and
/// title of recordings once the iPhone has imported them.
@Observable
final class Account {
  static let shared = Account()

  /// The API's address, e.g. https://training.marcushaller.de/api
  var serverURL: String
  private(set) var isSignedIn: Bool
  private(set) var today: TodayResponse
  private(set) var todayDate: String?
  private(set) var lastError: String?
  private(set) var isLoading = false

  private let session: URLSession = {
    let configuration = URLSessionConfiguration.default
    configuration.timeoutIntervalForRequest = 20
    configuration.waitsForConnectivity = false
    return URLSession(configuration: configuration)
  }()

  init() {
    serverURL = UserDefaults.standard.string(forKey: "serverURL") ?? ""
    isSignedIn = Keychain.get("refreshToken") != nil
    if let data = UserDefaults.standard.data(forKey: "today"),
      let cached = try? JSONDecoder().decode(TodayResponse.self, from: data)
    {
      today = cached
      todayDate = UserDefaults.standard.string(forKey: "todayDate")
    } else {
      today = .empty
    }
  }

  /// The sessions of today only: yesterday's are not today's plan
  var sessionsToday: [PlannedSession] {
    today.sessions(on: Self.day(Date()), fetched: todayDate)
  }

  /// The days ahead, up to a week after the last time there was network
  var sessionsAhead: [PlannedSession] { today.sessions(after: Self.day(Date())) }

  // MARK: - Sign-in

  private struct Tokens: Codable {
    var accessToken: String
    var refreshToken: String
  }

  func signIn(email: String, password: String) async {
    lastError = nil
    UserDefaults.standard.set(serverURL, forKey: "serverURL")
    do {
      let body = try JSONEncoder().encode(["email": email, "password": password])
      store(try await logIn(body))
      await refreshToday()
      await syncSettings()
    } catch {
      lastError = error.localizedDescription
    }
  }

  /// The tokens for an e-mail and password. The address people know is the
  /// one of the web app, whose server refuses the sign-in (405, or 404 behind
  /// another one): the API is then looked for under /api.
  private func logIn(_ body: Data) async throws -> Tokens {
    func attempt() async throws -> Tokens {
      let (data, _) = try await send("auth/login", method: "POST", body: body, authorized: false)
      return try JSONDecoder().decode(Tokens.self, from: data)
    }
    do {
      return try await attempt()
    } catch ServerError.status(let code) where code == 404 || code == 405 {
      let typed = serverURL
      guard let api = Self.apiAddress(typed) else { throw ServerError.status(code) }
      serverURL = api
      do {
        let tokens = try await attempt()
        UserDefaults.standard.set(api, forKey: "serverURL")
        return tokens
      } catch {
        serverURL = typed
        throw error
      }
    }
  }

  /// The address of the API behind the one of the web app; nil when it is
  /// the API's already
  static func apiAddress(_ address: String) -> String? {
    var base = address.trimmingCharacters(in: .whitespacesAndNewlines)
    while base.hasSuffix("/") { base.removeLast() }
    return base.isEmpty || base.lowercased().hasSuffix("/api") ? nil : base + "/api"
  }

  func signOut() {
    Keychain.set(nil, for: "accessToken")
    Keychain.set(nil, for: "refreshToken")
    isSignedIn = false
  }

  private func store(_ tokens: Tokens) {
    Keychain.set(tokens.accessToken, for: "accessToken")
    Keychain.set(tokens.refreshToken, for: "refreshToken")
    isSignedIn = true
  }

  /// A new pair of tokens; signed out when the refresh token expired
  private func refreshTokens() async throws {
    guard let refresh = Keychain.get("refreshToken") else { throw ServerError.notSignedIn }
    let body = try JSONEncoder().encode(["refreshToken": refresh])
    do {
      let (data, _) = try await send(
        "auth/refresh-token", method: "POST", body: body, authorized: false)
      store(try JSONDecoder().decode(Tokens.self, from: data))
    } catch ServerError.status(401) {
      signOut()
      throw ServerError.notSignedIn
    }
  }

  // MARK: - Requests

  private func url(_ path: String) throws -> URL {
    var base = serverURL.trimmingCharacters(in: .whitespacesAndNewlines)
    if base.isEmpty { throw ServerError.badServer }
    if !base.hasPrefix("http") { base = "https://" + base }
    while base.hasSuffix("/") { base.removeLast() }
    guard let url = URL(string: "\(base)/\(path)") else { throw ServerError.badServer }
    return url
  }

  /// A request, refreshing the access token once when it expired
  private func send(
    _ path: String, method: String = "GET", body: Data? = nil, authorized: Bool = true,
    retried: Bool = false
  ) async throws -> (Data, HTTPURLResponse) {
    var request = URLRequest(url: try url(path))
    request.httpMethod = method
    request.setValue("application/json", forHTTPHeaderField: "Accept")
    if let body {
      request.httpBody = body
      request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    }
    if authorized {
      guard let token = Keychain.get("accessToken") else { throw ServerError.notSignedIn }
      request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
    }
    let (data, response) = try await session.data(for: request)
    guard let http = response as? HTTPURLResponse else { throw ServerError.badServer }
    if http.statusCode == 401, authorized, !retried {
      try await refreshTokens()
      return try await send(path, method: method, body: body, authorized: true, retried: true)
    }
    guard (200..<300).contains(http.statusCode) else { throw ServerError.status(http.statusCode) }
    return (data, http)
  }

  /// What the server answers to a path, for the stores beside this one
  func load(_ path: String) async throws -> Data { try await send(path).0 }

  @discardableResult
  func put(_ path: String, _ body: Data) async throws -> Data {
    try await send(path, method: "PUT", body: body).0
  }

  /// A request for a download that goes on without the app. Its token is good
  /// for an hour: ask the server for something else first, which renews it.
  func request(_ path: String) throws -> URLRequest {
    guard let token = Keychain.get("accessToken") else { throw ServerError.notSignedIn }
    var request = URLRequest(url: try url(path))
    request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
    return request
  }

  // MARK: - Today

  static func day(_ date: Date) -> String {
    let c = Calendar.current.dateComponents([.year, .month, .day], from: date)
    return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
  }

  /// The day's sessions and zones; the cache stays when offline
  func refreshToday() async {
    guard isSignedIn else { return }
    isLoading = true
    defer { isLoading = false }
    let date = Self.day(Date())
    do {
      let (data, _) = try await send("watch/today?date=\(date)")
      let response = try JSONDecoder().decode(TodayResponse.self, from: data)
      today = response
      todayDate = date
      lastError = nil
      UserDefaults.standard.set(data, forKey: "today")
      UserDefaults.standard.set(date, forKey: "todayDate")
    } catch {
      lastError = error.localizedDescription
    }
  }

  // MARK: - Settings

  @ObservationIgnored private var isSyncingSettings = false
  @ObservationIgnored private var syncsSettingsAgain = false

  /// Sends what changed on the watch and takes what changed in the app. The
  /// server decides by the time of each change and answers with the settings
  /// that stand. Without network, or with a server that does not know the
  /// watch's settings yet, everything stays as it is until the next time.
  @MainActor
  func syncSettings(_ store: SettingsStore = .shared) async {
    guard isSignedIn else { return }
    // A change made while one runs goes out right after it
    if isSyncingSettings {
      syncsSettingsAgain = true
      return
    }
    isSyncingSettings = true
    defer { isSyncingSettings = false }
    repeat {
      syncsSettingsAgain = false
      await exchangeSettings(store)
    } while syncsSettingsAgain
  }

  @MainActor
  private func exchangeSettings(_ store: SettingsStore) async {
    do {
      let (data, _) = try await send("watch/settings")
      let known = try JSONDecoder().decode(RemoteSettingsList.self, from: data).sports
      for sport in Sport.allCases {
        let remote = known.first { $0.sport == sport.rawValue }?.settings
        let changedAt = store.unsent[sport]
        if let remote, changedAt == nil {
          store.take(remote, for: sport, sent: nil)
          continue
        }
        // Set up before the server kept the settings: sent as very old, so
        // that a change made in the app meanwhile stands
        let upload = RemoteSettingsUpload(
          store.settings(for: sport), changedAt: changedAt ?? Date(timeIntervalSince1970: 0))
        let (answer, _) = try await send(
          "watch/settings/\(sport.rawValue)", method: "PUT", body: try JSONEncoder().encode(upload))
        let entry = try JSONDecoder().decode(RemoteSettingsEntry.self, from: answer)
        store.take(entry.settings, for: sport, sent: changedAt)
      }
    } catch {}
    // On its own: a server older than the presets does not know the address
    if let (data, _) = try? await send("watch/presets"),
      let list = try? JSONDecoder().decode(PagePresetList.self, from: data)
    {
      store.take(list.presets)
    }
  }

  // MARK: - Corrections after the import

  /// A recording whose sport or title Apple Health cannot carry
  struct Correction: Codable, Hashable {
    var start: Date
    var sport: String
    var name: String
  }

  private let correctionsKey = "pendingCorrections"

  private var corrections: [Correction] {
    get {
      guard let data = UserDefaults.standard.data(forKey: correctionsKey) else { return [] }
      return (try? JSONDecoder().decode([Correction].self, from: data)) ?? []
    }
    set {
      UserDefaults.standard.set(try? JSONEncoder().encode(newValue), forKey: correctionsKey)
    }
  }

  func queueCorrection(start: Date, sport: Sport, name: String) {
    corrections.append(Correction(start: start, sport: sport.serverSport, name: name))
  }

  /// The server has the recording from the watch itself
  func dropCorrection(start: Date) {
    corrections.removeAll { abs($0.start.timeIntervalSince(start)) < 1 }
  }

  private struct ServerEvent: Decodable {
    var eventId: Int
    var type: String
    var startDate: String
    var name: String?
    var sport: String?
  }

  /// Gives the imported activities their sport and title; a recording the
  /// iPhone has not imported yet waits for the next time, two weeks at most
  func applyCorrections() async {
    guard isSignedIn else { return }
    var waiting: [Correction] = []
    let parser = ISO8601DateFormatter()
    parser.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    let plain = ISO8601DateFormatter()
    let tried = corrections
    for correction in tried {
      if Date().timeIntervalSince(correction.start) > 14 * 86400 { continue }
      do {
        let from = parser.string(from: correction.start.addingTimeInterval(-3600))
        let to = parser.string(from: correction.start.addingTimeInterval(3600))
        let query = "event?startDate=\(Self.escape(from))&endDate=\(Self.escape(to))"
        let (data, _) = try await send(query)
        let events = try JSONDecoder().decode([ServerEvent].self, from: data)
        let match = events.first { event in
          guard event.type == "ACTIVITY",
            let date = parser.date(from: event.startDate) ?? plain.date(from: event.startDate)
          else { return false }
          return abs(date.timeIntervalSince(correction.start)) < 120
        }
        guard let match else {
          waiting.append(correction)
          continue
        }
        if match.sport != correction.sport || match.name != correction.name {
          let body = try JSONEncoder().encode([
            "type": "ACTIVITY", "sport": correction.sport, "name": correction.name,
          ])
          _ = try await send("event/\(match.eventId)", method: "PATCH", body: body)
        }
      } catch {
        waiting.append(correction)
      }
    }
    // Some can have been added or dropped meanwhile
    let done = Set(tried).subtracting(waiting)
    corrections = corrections.filter { !done.contains($0) }
  }

  private static func escape(_ value: String) -> String {
    value.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? value
  }
}
