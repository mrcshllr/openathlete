import SwiftUI

/// The symbol of a WMO code; without colours when the forecast is old
struct WeatherSymbol: View {
  let code: Int
  var isNight = false
  var isGrey = false

  var body: some View {
    Image(systemName: WeatherStatus.symbol(code, isNight: isNight))
      .symbolRenderingMode(isGrey ? .monochrome : .multicolor)
      .foregroundStyle(isGrey ? .gray : .white)
      .accessibilityLabel(WeatherStatus.name(code))
  }
}

private func gustColor(_ gusts: Double) -> Color {
  gusts >= WeatherStatus.strongGusts ? GraphicPainter.warning : .primary
}

// MARK: - Under the controls

/// The weather in two lines; a tap opens the hours
struct WeatherLine: View {
  let action: () -> Void
  @Environment(WorkoutManager.self) private var workout
  @Environment(\.isPageShown) private var isShown

  var body: some View {
    let weather = workout.pageValues(shown: isShown).snapshot.weather
    let hasStorm = weather?.storm != nil
    Button(action: action) {
      HStack(spacing: 6) {
        if hasStorm {
          Image(systemName: "bolt.fill").foregroundStyle(.yellow)
        } else if let now = weather?.now {
          WeatherSymbol(
            code: now.code, isNight: weather?.isNight == true, isGrey: weather?.age == .old)
        } else {
          Image(systemName: "cloud.fill").foregroundStyle(.gray)
        }
        VStack(alignment: .leading, spacing: 0) {
          Text(title(weather)).font(.system(size: 13, weight: .semibold))
          Text(note(weather)).font(.system(size: 11)).foregroundStyle(.secondary)
        }
        .lineLimit(1)
        .minimumScaleFactor(0.7)
        Spacer(minLength: 0)
        Image(systemName: "chevron.right").font(.system(size: 11, weight: .semibold))
          .foregroundStyle(.secondary)
      }
      .padding(.horizontal, 10)
      .frame(maxWidth: .infinity, minHeight: 38)
      .background(
        hasStorm
          ? Color(red: 0.70, green: 0.08, blue: 0.10) : Color(red: 0.12, green: 0.25, blue: 0.38),
        in: RoundedRectangle(cornerRadius: 19))
    }
    .buttonStyle(.plain)
    .accessibilityHint("Öffnet das Wetter der nächsten Stunden")
    .accessibilityIdentifier("Wetterzeile")
  }

  private func title(_ weather: WeatherStatus?) -> String {
    if let storm = weather?.stormText { return storm }
    guard let weather, let now = weather.now else { return "Kein aktuelles Wetter" }
    return "\(WeatherStatus.degrees(now.temperature)), \(weather.fallingText)"
  }

  private func note(_ weather: WeatherStatus?) -> String {
    guard let weather, let now = weather.now else { return "Antippen für mehr" }
    if weather.age == .old { return "Stand \(Format.clock(weather.asOf))" }
    return "Böen \(Format.integer(now.gusts)) km/h"
  }
}

// MARK: - The page of the recording

struct WeatherPage: View {
  let onOpen: () -> Void
  @Environment(WorkoutManager.self) private var workout
  @Environment(\.isPageShown) private var isShown

  var body: some View {
    let snapshot = workout.pageValues(shown: isShown).snapshot
    GeometryReader { geometry in
      Group {
        if let weather = snapshot.weather, let now = weather.now {
          WeatherNow(snapshot: snapshot, weather: weather, now: now, height: geometry.size.height)
        } else {
          WeatherGone(snapshot: snapshot)
        }
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
      .overlay(alignment: .topLeading) {
        StatusLine().offset(x: 28, y: -(geometry.safeAreaInsets.top * 0.5 + 7))
      }
    }
    .padding(.horizontal, 8)
    // Above the page dots
    .padding(.bottom, 12)
    .ignoresSafeArea(edges: .bottom)
    .contentShape(Rectangle())
    .onTapGesture(perform: onOpen)
    .accessibilityElement(children: .contain)
    .accessibilityAction(named: "Stunden und Route", onOpen)
    .accessibilityIdentifier("Wetter")
  }
}

private struct WeatherNow: View {
  let snapshot: MetricsSnapshot
  let weather: WeatherStatus
  let now: WeatherHour
  let height: CGFloat

  private var isOld: Bool { weather.age == .old }

  var body: some View {
    VStack(alignment: .leading, spacing: 3) {
      if let storm = weather.stormText {
        Label(storm, systemImage: "bolt.fill")
          .font(.system(size: 13, weight: .semibold))
          .lineLimit(1)
          .minimumScaleFactor(0.7)
          .padding(.horizontal, 8)
          .frame(maxWidth: .infinity, minHeight: 24, alignment: .leading)
          .background(
            Color(red: 0.76, green: 0.09, blue: 0.12), in: RoundedRectangle(cornerRadius: 8))
      }
      if isOld {
        Text("Stand \(Format.clock(weather.asOf)), \(weather.ageText(at: snapshot.clock))")
          .font(.system(size: 13, weight: .semibold))
          .foregroundStyle(GraphicPainter.warning)
          .lineLimit(1)
          .minimumScaleFactor(0.7)
          .frame(maxWidth: .infinity, minHeight: 22)
          .background(GraphicPainter.warning.opacity(0.25), in: Capsule())
      }
      HStack(spacing: 6) {
        WeatherSymbol(code: now.code, isNight: weather.isNight, isGrey: isOld)
          .font(.system(size: 26))
        Text(WeatherStatus.degrees(now.temperature))
          .font(.system(size: 40, weight: .semibold, design: .rounded))
          .monospacedDigit()
          .fixedSize()
          .padding(.vertical, -5)
          .accessibilityLabel("\(Format.integer(now.temperature)) Grad auf deiner Höhe")
        Spacer(minLength: 0)
        VStack(alignment: .trailing, spacing: 1) {
          Text("gefühlt \(WeatherStatus.degrees(now.feelsLike))")
          Text("Böen \(Format.integer(now.gusts)) km/h")
            .foregroundStyle(isOld ? .gray : gustColor(now.gusts))
        }
        .font(.system(size: 12, weight: .medium))
      }
      .lineLimit(1)
      .minimumScaleFactor(0.6)
      .foregroundStyle(isOld ? .gray : .white)
      Text(weather.sentence)
        .font(.system(size: 14, weight: .semibold))
        .foregroundStyle(
          isOld
            ? .gray : weather.falling == nil ? .white : GraphicPainter.color(weather.falling?.kind)
        )
        .lineLimit(2)
        .minimumScaleFactor(0.8)
        .fixedSize(horizontal: false, vertical: true)
      Divider()
      HStack {
        Text("NÄCHSTE 2 STD.")
        Spacer(minLength: 4)
        Text(amount).monospacedDigit()
      }
      .font(.system(size: 11, weight: .semibold))
      .foregroundStyle(.white.opacity(0.8))
      .lineLimit(1)
      Canvas { context, area in
        GraphicPainter(snapshot: snapshot, interval: nil, compact: false)
          .precipitation(context, area)
      }
      .frame(minHeight: 30, maxHeight: .infinity)
      .accessibilityLabel(weather.fallingText)
      Text(
        isOld
          ? WeatherStore.shared.problem ?? "Neues Wetter wird geladen"
          : "Stand \(Format.clock(weather.asOf))"
      )
      .font(.system(size: 11))
      .foregroundStyle(isOld ? GraphicPainter.warning : .secondary)
      .lineLimit(1)
      .minimumScaleFactor(0.6)
      .frame(maxWidth: .infinity)
    }
  }

  private var amount: String {
    let most = weather.quarters.map(\.precipitation).max() ?? 0
    guard weather.quarters.contains(where: { $0.kind != nil }) else { return "trocken" }
    return "bis \(Format.decimal(most, digits: 1).replacingOccurrences(of: ".", with: ",")) mm"
  }
}

/// Without a forecast one can rely on, what the watch measures itself
private struct WeatherGone: View {
  let snapshot: MetricsSnapshot

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      if let storm = snapshot.weather?.stormText {
        Label(storm, systemImage: "bolt.fill").font(.footnote.weight(.semibold))
          .foregroundStyle(.red)
      }
      Text("Kein aktuelles Wetter")
        .font(.headline).foregroundStyle(GraphicPainter.warning)
        .fixedSize(horizontal: false, vertical: true)
      Text(
        snapshot.weather.map { "Letzter Stand \(Format.clock($0.asOf))" }
          ?? WeatherStore.shared.problem ?? "Kommt, sobald die Uhr Empfang und Netz hat."
      )
      .font(.caption2).foregroundStyle(.secondary)
      .lineLimit(3)
      Divider()
      PressureView(trend: snapshot.pressure ?? PressureTrend(), snapshot: snapshot)
    }
  }
}

private struct PressureView: View {
  let trend: PressureTrend
  let snapshot: MetricsSnapshot

  var body: some View {
    let direction = trend.direction
    let color: Color = direction == .falling ? .red : direction == .rising ? .green : .white
    Text("LUFTDRUCK DER UHR").font(.system(size: 11, weight: .semibold))
      .foregroundStyle(.white.opacity(0.8))
    if let direction, let change = trend.change {
      HStack(alignment: .firstTextBaseline) {
        Text(direction.title).font(.system(size: 24, weight: .semibold)).foregroundStyle(color)
        Spacer(minLength: 4)
        Text(words(change)).font(.system(size: 12, weight: .medium)).monospacedDigit()
      }
      .lineLimit(1)
      .minimumScaleFactor(0.7)
      Canvas { context, area in
        GraphicPainter(snapshot: snapshot, interval: nil, compact: false)
          .pressure(context, area, trend, color)
      }
      .accessibilityHidden(true)
      if direction == .unclear {
        Text("Zu viele Höhenmeter für eine sichere Aussage")
          .font(.system(size: 11)).foregroundStyle(.secondary).lineLimit(2)
      }
    } else {
      Text("Tendenz nach 45 Minuten Aufzeichnung").font(.footnote).foregroundStyle(.secondary)
    }
  }

  private func words(_ change: Double) -> String {
    let amount = Format.decimal(abs(change), digits: 1).replacingOccurrences(of: ".", with: ",")
    let hours = Format.decimal(trend.hours, digits: trend.hours >= 2.9 ? 0 : 1)
      .replacingOccurrences(of: ".", with: ",")
    return "\(change < 0 ? "−" : "+")\(amount) hPa in \(hours) h"
  }
}

// MARK: - Hours and route

/// Beside each other: the hours, the places of the route, the warnings
struct WeatherSheet: View {
  @Environment(WorkoutManager.self) private var workout
  @State private var page = Self.firstPage

  private static var firstPage: Int {
    #if DEBUG
      return UserDefaults.standard.integer(forKey: "demoWeatherSheet")
    #else
      return 0
    #endif
  }

  var body: some View {
    let weather = workout.pageValues(shown: true).snapshot.weather
    NavigationStack {
      Group {
        if let weather, weather.now != nil || !weather.warnings.isEmpty {
          TabView(selection: $page) {
            WeatherHours(weather: weather).tag(0)
            if !weather.stops.isEmpty { WeatherOnRoute(weather: weather).tag(1) }
            if !weather.warnings.isEmpty { WeatherWarnings(weather: weather).tag(2) }
          }
          .tabViewStyle(.page)
        } else {
          Text(WeatherStore.shared.problem ?? "Kein aktuelles Wetter")
            .font(.footnote).multilineTextAlignment(.center)
        }
      }
      .navigationTitle(page == 1 ? "Route" : page == 2 ? "Warnungen" : "Stunden")
      .navigationBarTitleDisplayMode(.inline)
    }
  }
}

private struct WeatherHours: View {
  let weather: WeatherStatus

  var body: some View {
    // Rain and snow in one column: its head says which
    let isSnow = weather.hours.reduce(0) { $0 + $1.snowfall } > 0
    ScrollView {
      Grid(horizontalSpacing: 6, verticalSpacing: 5) {
        GridRow {
          Color.clear.gridCellUnsizedAxes([.horizontal, .vertical]).gridCellColumns(2)
          Text("TEMP")
          Text("BÖEN")
          Text(isSnow ? "cm" : "mm").foregroundStyle(GraphicPainter.color(isSnow ? .snow : .rain))
        }
        .font(.system(size: 10, weight: .semibold))
        .foregroundStyle(.secondary)
        ForEach(weather.hours, id: \.time) { hour in
          GridRow {
            Text(Format.clock(Date(timeIntervalSince1970: hour.time)).prefix(2))
              .foregroundStyle(.secondary)
            WeatherSymbol(code: hour.code, isGrey: weather.age == .old).font(.system(size: 15))
            Text(WeatherStatus.degrees(hour.temperature))
            Text(Format.integer(hour.gusts)).foregroundStyle(gustColor(hour.gusts))
            amount(hour, isSnow)
          }
          .font(.system(size: 15, weight: .semibold, design: .rounded))
          .monospacedDigit()
          .accessibilityElement(children: .combine)
        }
      }
      .frame(maxWidth: .infinity)
      footer
    }
    .accessibilityIdentifier("Wetter Stunden")
  }

  private func amount(_ hour: WeatherHour, _ isSnow: Bool) -> some View {
    let amount = isSnow ? hour.snowfall : hour.precipitation
    let text =
      amount < 0.05 ? "0" : amount >= 2 ? Format.integer(amount) : Format.decimal(amount, digits: 1)
    return Text(text.replacingOccurrences(of: ".", with: ","))
      .foregroundStyle(
        hour.step.kind == nil ? Color.secondary : GraphicPainter.color(isSnow ? .snow : .rain))
  }

  /// Open-Meteo's licence asks for its name beside the data
  private var footer: some View {
    VStack(spacing: 2) {
      if let sunset = weather.sunset { Text("Dunkel ab \(Format.clock(sunset))") }
      Text("Wetter: \(weather.sourceName), \(Format.clock(weather.asOf))")
    }
    .font(.system(size: 10))
    .foregroundStyle(.secondary)
    .padding(.top, 6)
    .padding(.bottom, 26)
  }
}

private struct WeatherOnRoute: View {
  let weather: WeatherStatus

  var body: some View {
    let hardest = weather.hardestStop
    ScrollView {
      VStack(spacing: 4) {
        ForEach(weather.stops) { stop in
          row(stop, isHardest: stop.id == hardest?.id)
        }
        if let sunset = weather.sunset {
          Text("Dunkel ab \(Format.clock(sunset))").font(.system(size: 11))
            .foregroundStyle(
              weather.stops.last.map { $0.arrival > sunset } == true
                ? GraphicPainter.warning : .secondary)
        }
        Text("Wetter: \(weather.sourceName), \(Format.clock(weather.asOf))")
          .font(.system(size: 10)).foregroundStyle(.secondary).padding(.bottom, 26)
      }
    }
    .accessibilityIdentifier("Wetter Route")
  }

  private func row(_ stop: WeatherStatus.Stop, isHardest: Bool) -> some View {
    let isOld = weather.age == .old
    return HStack(spacing: 4) {
      VStack(alignment: .leading, spacing: 0) {
        Text(stop.name).font(.system(size: 14, weight: .semibold))
          .foregroundStyle(isHardest ? GraphicPainter.warning : .primary)
        Text("\(Format.clock(stop.arrival)), \(Format.integer(stop.altitude)) m")
          .font(.system(size: 11)).foregroundStyle(.secondary).monospacedDigit()
      }
      Spacer(minLength: 0)
      WeatherSymbol(code: stop.weather.code, isGrey: isOld).font(.system(size: 16))
      VStack(alignment: .trailing, spacing: 0) {
        Text(WeatherStatus.degrees(stop.weather.temperature))
          .font(.system(size: 16, weight: .semibold, design: .rounded))
        Text("\(Format.integer(stop.weather.gusts)) km/h").font(.system(size: 11))
          .foregroundStyle(isOld ? .gray : gustColor(stop.weather.gusts))
      }
      .monospacedDigit()
      .frame(minWidth: 48, alignment: .trailing)
    }
    .lineLimit(1)
    .minimumScaleFactor(0.7)
    .padding(.horizontal, 8)
    .padding(.vertical, 4)
    .background(
      isHardest ? GraphicPainter.warning.opacity(0.22) : .white.opacity(0.1),
      in: RoundedRectangle(cornerRadius: 9)
    )
    .overlay {
      if isHardest {
        RoundedRectangle(cornerRadius: 9).strokeBorder(GraphicPainter.warning, lineWidth: 1.5)
      }
    }
    .accessibilityElement(children: .combine)
  }
}

private struct WeatherWarnings: View {
  let weather: WeatherStatus

  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 6) {
        ForEach(weather.warnings) { warning in
          VStack(alignment: .leading, spacing: 1) {
            Text(warning.title).font(.system(size: 14, weight: .semibold))
              .foregroundStyle(warning.isThunderstorm ? .red : GraphicPainter.warning)
            Text(time(warning)).font(.system(size: 11)).foregroundStyle(.secondary)
          }
          .frame(maxWidth: .infinity, alignment: .leading)
          .padding(8)
          .background(.white.opacity(0.1), in: RoundedRectangle(cornerRadius: 9))
        }
        Text("Quelle: Deutscher Wetterdienst, für dein Gebiet am Ort der Abfrage")
          .font(.system(size: 10)).foregroundStyle(.secondary).padding(.bottom, 26)
      }
    }
    .accessibilityIdentifier("Wetter Warnungen")
  }

  private func time(_ warning: WeatherWarning) -> String {
    let from = AvalancheText.time(Date(timeIntervalSince1970: warning.onset))
    guard let expires = warning.expires else { return "ab \(from)" }
    return "\(from) bis \(AvalancheText.time(Date(timeIntervalSince1970: expires)))"
  }
}

// MARK: - A change, over the pages

struct WeatherNoticeView: View {
  let notice: WeatherNotice

  var body: some View {
    Group {
      switch notice {
      case .change(let change): self.change(change)
      case .storm(let storm): self.storm(storm)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    .accessibilityIdentifier("Wetterhinweis")
  }

  private func change(_ change: WeatherNotice.Change) -> some View {
    VStack(alignment: .leading, spacing: 4) {
      Label {
        Text(change.title).foregroundStyle(GraphicPainter.warning)
      } icon: {
        Image(systemName: change.symbol).symbolRenderingMode(.multicolor)
      }
      .font(.title3.weight(.semibold))
      Text("in \(change.minutes) min").font(.headline)
      HStack(spacing: 14) {
        if let gusts = change.gusts { figure("BÖEN BIS", "\(Format.integer(gusts)) km/h") }
        if let feels = change.feelsLike { figure("GEFÜHLT", WeatherStatus.degrees(feels)) }
      }
      if let place = change.place {
        Text(place).font(.footnote).foregroundStyle(.secondary)
      }
    }
    .lineLimit(2)
    .minimumScaleFactor(0.7)
    .padding(10)
    .frame(maxHeight: .infinity)
  }

  private func storm(_ storm: WeatherNotice.Storm) -> some View {
    VStack(alignment: .leading, spacing: 5) {
      HStack(spacing: 8) {
        Image(systemName: "bolt.fill").font(.title2).foregroundStyle(.yellow)
        VStack(alignment: .leading, spacing: 0) {
          Text("Gewitter").font(.title3.weight(.semibold))
          Text(storm.from.map { "ab etwa \(Format.clock($0))" } ?? "jetzt möglich")
            .font(.footnote.weight(.semibold))
        }
      }
      .padding(10)
      .frame(maxWidth: .infinity, alignment: .leading)
      .background(Color(red: 0.76, green: 0.09, blue: 0.12))
      VStack(alignment: .leading, spacing: 3) {
        Text(
          storm.isOfficial
            ? "DWD-Warnung\(storm.until.map { " bis \(Format.clock($0))" } ?? "")"
            : "Laut Vorhersage"
        )
        .font(.footnote.weight(.semibold))
        if !storm.others.isEmpty {
          Text(storm.others.joined(separator: ", ")).font(.caption2).foregroundStyle(.secondary)
        }
        if let arrival = storm.arrival, let late = storm.late {
          Divider()
          Text("ENDE DER ROUTE").font(.system(size: 10, weight: .semibold))
            .foregroundStyle(.secondary)
          HStack(alignment: .firstTextBaseline, spacing: 6) {
            Text(Format.clock(arrival))
              .font(.system(size: 22, weight: .semibold, design: .rounded)).monospacedDigit()
            Text(words(late, isThere: storm.from == nil)).font(.caption2)
          }
          .foregroundStyle(late > 0 ? GraphicPainter.warning : .green)
        }
      }
      .padding(.horizontal, 10)
    }
    .lineLimit(2)
    .minimumScaleFactor(0.7)
  }

  private func words(_ late: Int, isThere: Bool) -> String {
    if isThere { return "mitten im Gewitter" }
    let minutes = abs(late)
    let time = minutes < 90 ? "\(minutes) min" : "\(minutes / 60) h"
    return late > 0 ? "\(time) zu spät" : "\(time) vorher"
  }

  private func figure(_ label: String, _ value: String) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      Text(label).font(.system(size: 10, weight: .semibold)).foregroundStyle(.secondary)
      Text(value).font(.system(size: 20, weight: .semibold, design: .rounded)).monospacedDigit()
    }
    .lineLimit(1)
  }
}
