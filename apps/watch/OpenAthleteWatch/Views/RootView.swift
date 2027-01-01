import SwiftUI

/// The start: today's planned sessions, the sports, settings and account.
/// During a recording, the workout's pages instead.
struct RootView: View {
  @Environment(WorkoutManager.self) private var workout
  @Environment(Account.self) private var account
  @Environment(SettingsStore.self) private var settings
  @Environment(\.scenePhase) private var scenePhase
  @State private var lastSync = Date.distantPast

  /// Not during a recording, where each raise of the wrist opens the app and
  /// the radio is what empties the battery; and not twice within a minute
  private func sync() {
    guard !workout.isRecording, !workout.isRecovering,
      Date().timeIntervalSince(lastSync) >= 60
    else { return }
    lastSync = Date()
    Task { await account.syncSettings() }
    Task { await Outbox.shared.send() }
    Task { await RouteStore.shared.refresh() }
    Task {
      await VectorMapStore.shared.refresh()
      // Of the areas just taken over
      await AvalancheStore.shared.refreshIfOld()
    }
  }

  var body: some View {
    Group {
      if workout.isRecording {
        WorkoutView()
      } else if workout.state == .saved, let summary = workout.summary {
        SummaryView(summary: summary)
      } else if workout.isRecovering {
        ProgressView("Training wird fortgesetzt …")
      } else {
        StartList()
      }
    }
    .task {
      #if DEBUG
        if SensorManager.isDemo { SensorManager.shared.startDemo() }
        if WorkoutManager.isDemo {
          workout.startDemo()
          return
        }
        if SensorManager.isDemo { return }
      #endif
      await workout.requestAuthorization()
      await account.refreshToday()
      await account.applyCorrections()
    }
    // Each time the app opens, for what changed in the OpenAthlete app
    .onChange(of: scenePhase, initial: true) { _, phase in
      if phase == .active { sync() }
    }
    // What changed in the OpenAthlete app during the recording
    .onChange(of: workout.isRecording) { _, isRecording in
      if !isRecording, scenePhase == .active { sync() }
    }
    // After a change on the watch, once the fingers rest
    .task(id: settings.revision) {
      guard settings.revision > 0 else { return }
      do { try await Task.sleep(for: .seconds(2)) } catch { return }
      Task { await account.syncSettings() }
    }
  }
}

private struct StartList: View {
  @Environment(WorkoutManager.self) private var workout
  @Environment(Account.self) private var account

  var body: some View {
    NavigationStack {
      List {
        if case .failed(let message) = workout.state {
          Text(message).font(.footnote).foregroundStyle(.red)
        }
        if !workout.interrupted.isEmpty {
          Section("Unterbrochen") {
            ForEach(workout.interrupted) { InterruptedLink(recording: $0) }
          }
        }
        if !account.sessionsToday.isEmpty {
          Section("Heute geplant") {
            ForEach(account.sessionsToday) { PlannedSessionLink(session: $0, day: nil) }
          }
        }
        Section("Frei aufzeichnen") {
          ForEach(Sport.allCases) { sport in
            NavigationLink {
              PreStartView(sport: sport, session: nil)
            } label: {
              Label(sport.title, systemImage: sport.symbol)
            }
          }
        }
        if !account.sessionsAhead.isEmpty {
          Section("Nächste Tage") {
            ForEach(account.sessionsAhead) {
              PlannedSessionLink(session: $0, day: PlannedDay.title($0.date))
            }
          }
        }
        Section {
          NavigationLink {
            RouteListView()
          } label: {
            Label("Routen", systemImage: "point.topleft.down.to.point.bottomright.curvepath")
          }
          NavigationLink {
            MapSettingsView()
          } label: {
            Label("Karten", systemImage: "map")
          }
          if AvalancheStore.shared.report?.regions.isEmpty == false {
            NavigationLink {
              AvalancheListView()
            } label: {
              Label("Lawinenlagebericht", systemImage: "mountain.2")
            }
          }
          NavigationLink {
            SensorListView()
          } label: {
            Label("Sensoren", systemImage: "sensor.tag.radiowaves.forward")
          }
          NavigationLink {
            SettingsListView()
          } label: {
            Label("Datenseiten", systemImage: "square.grid.2x2")
          }
          NavigationLink {
            AccountView()
          } label: {
            Label(
              account.isSignedIn ? "Konto" : "Anmelden",
              systemImage: account.isSignedIn ? "person.crop.circle.badge.checkmark" : "person.crop.circle")
          }
        }
      }
      .navigationTitle("OpenAthlete")
      .refreshable { await account.refreshToday() }
    }
  }
}

/// Before the start: the GPS's state, the session's steps, and the button
struct PreStartView: View {
  let sport: Sport
  let session: PlannedSession?
  @Environment(WorkoutManager.self) private var workout
  @Environment(\.scenePhase) private var scenePhase
  @Environment(\.dismiss) private var dismiss
  @State private var routeId: Int?
  @State private var leftAt: Date?

  var body: some View {
    ScrollView {
      VStack(spacing: 10) {
        Image(systemName: sport.symbol).font(.title2).foregroundStyle(.tint)
        Text(session?.name ?? sport.title).font(.headline).multilineTextAlignment(.center)
        HStack(spacing: 6) {
          Circle()
            .fill(workout.gpsReady ? .green : .orange)
            .frame(width: 8, height: 8)
          Text(workout.gpsReady ? "GPS bereit" : "GPS sucht …").font(.footnote)
        }
        SensorStates(sport: sport)
        if let session, let day = PlannedDay.title(session.date) {
          Text("Geplant für \(day)").font(.footnote).foregroundStyle(.secondary)
        }
        Button {
          workout.start(
            sport: sport, planned: session, route: routeId.flatMap(RouteStore.shared.route))
        } label: {
          Label(sensorsReady ? "Start" : "Trotzdem starten", systemImage: "play.fill")
            .frame(maxWidth: .infinity)
        }
        .buttonStyle(.borderedProminent)
        .tint(sensorsReady ? .green : .gray)
        if !sensorsReady {
          Text("Verbindet sich auch noch während der Aufzeichnung.")
            .font(.caption2).foregroundStyle(.secondary).multilineTextAlignment(.center)
        }

        RouteChoice(sport: sport, routeId: $routeId)

        if let session {
          let profile = AthleteProfile(today: Account.shared.today, sport: sport)
          let steps = RunStep.flatten(session.steps, profile: profile)
          if !steps.isEmpty {
            if steps.count > 1 {
              SessionProfileView(steps: steps, sport: sport).frame(height: 34)
            }
            PlannedStepList(steps: session.steps, profile: profile)
              .frame(maxWidth: .infinity, alignment: .leading)
          }
          if !session.description.isEmpty {
            Text(session.description).font(.footnote).foregroundStyle(.secondary)
          }
        }
      }
    }
    .onAppear {
      offer()
      workout.warmUp()
      SensorManager.shared.hold(SensorManager.shared.sensors(for: sport), for: "start")
    }
    .onChange(of: routeId) { offer() }
    // Left open some time ago, the page must not decide what the Action
    // button starts now
    .onChange(of: scenePhase) { _, phase in
      if phase == .background {
        leftAt = Date()
        workout.prepared?.validUntil = Date().addingTimeInterval(600)
      } else if phase == .active, let left = leftAt {
        leftAt = nil
        if Date().timeIntervalSince(left) < 600 { offer() } else { dismiss() }
      }
    }
    .onDisappear {
      workout.prepared = nil
      if !workout.isRecording { workout.coolDown() }
      SensorManager.shared.release("start")
    }
  }

  /// The Action button starts what this page shows
  private func offer() {
    workout.prepared = .init(sport: sport, session: session, routeId: routeId)
  }

  private var sensorsReady: Bool {
    let manager = SensorManager.shared
    return manager.sensors(for: sport).allSatisfy { manager.connected.contains($0.id) }
  }
}
