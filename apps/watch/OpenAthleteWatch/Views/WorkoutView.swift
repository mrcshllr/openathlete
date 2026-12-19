import MapKit
import SwiftUI
import WatchKit

/// The recording's pages, turned with the Digital Crown: the controls
/// first (above), then the data pages, the planned session and the map.
struct WorkoutView: View {
  @Environment(WorkoutManager.self) private var workout
  @State private var selection = 1

  var body: some View {
    let settings = workout.settings
    TabView(selection: $selection) {
      ControlsView(selection: $selection).tag(0)
      ForEach(Array(settings.pages.enumerated()), id: \.element.id) { index, page in
        DataPageView(page: page).tag(index + 1)
      }
      if workout.hasSession {
        IntervalView().tag(100)
      }
      if settings.showMap {
        MapPageView().tag(200)
      }
    }
    .tabViewStyle(.verticalPage)
  }
}

/// One data page of the recording
struct DataPageView: View {
  let page: DataPage
  @Environment(WorkoutManager.self) private var workout

  var body: some View {
    VStack(spacing: 0) {
      StatusLine()
      DataPageGrid(
        page: page, snapshot: workout.snapshot, interval: workout.interval,
        ngpMinutes: workout.settings.ngpMinutes)
    }
    .ignoresSafeArea(edges: .bottom)
  }
}

/// The fields of a page in their layout: on the recording, and as the
/// preview of the options menu, where a long press picks a slot's field
struct DataPageGrid: View {
  let page: DataPage
  let snapshot: MetricsSnapshot
  let interval: IntervalStatus?
  let ngpMinutes: Int
  var onLongPress: ((Int) -> Void)? = nil

  var body: some View {
    let fields = page.fields
    GeometryReader { geometry in
      let rows = Self.rows(page.layout)
      // A wide first row (5 and 7 fields) gets more height than the others
      let weights = rows.map { $0.count == 1 && rows.count > 3 ? 1.4 : 1.0 }
      let unit = geometry.size.height / CGFloat(weights.reduce(0, +))
      VStack(spacing: 0) {
        ForEach(Array(rows.enumerated()), id: \.offset) { rowIndex, columns in
          HStack(spacing: 0) {
            ForEach(columns, id: \.self) { slot in
              if slot < fields.count {
                cell(slot: slot, field: fields[slot], columns: columns.count, rows: rows.count)
              }
            }
          }
          .frame(height: unit * CGFloat(weights[rowIndex]))
          .overlay(alignment: .bottom) {
            if rowIndex < rows.count - 1 {
              Rectangle().fill(.white.opacity(0.15)).frame(height: 0.5)
            }
          }
        }
      }
    }
  }

  @ViewBuilder
  private func cell(slot: Int, field: DataField, columns: Int, rows: Int) -> some View {
    let content = FieldCell(
      field: field, label: field.label(ngpMinutes: ngpMinutes),
      value: field.value(snapshot, interval: interval),
      size: Self.size(columns: columns, rows: rows))
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .contentShape(Rectangle())
    if let onLongPress {
      content
        .overlay(RoundedRectangle(cornerRadius: 4).stroke(.white.opacity(0.25), lineWidth: 0.5))
        .onLongPressGesture(minimumDuration: 0.5) { onLongPress(slot) }
    } else {
      content
    }
  }

  /// The slots of each row, in reading order
  static func rows(_ layout: PageLayout) -> [[Int]] {
    switch layout {
    case .three: return [[0], [1], [2]]
    case .four: return [[0, 1], [2, 3]]
    case .five: return [[0], [1, 2], [3, 4]]
    case .six: return [[0, 1], [2, 3], [4, 5]]
    case .seven: return [[0], [1, 2], [3, 4], [5, 6]]
    case .eight: return [[0, 1], [2, 3], [4, 5], [6, 7]]
    }
  }

  static func size(columns: Int, rows: Int) -> FieldCell.Size {
    switch (columns, rows) {
    case (1, ...3): return .large
    case (1, _): return .medium
    case (_, ...2): return .medium
    case (_, 3): return .small
    default: return .tiny
    }
  }
}

/// The time of day, the recording's state and the lap
private struct StatusLine: View {
  @Environment(WorkoutManager.self) private var workout

  var body: some View {
    HStack {
      Image(systemName: workout.state == .paused ? "pause.fill" : "record.circle")
        .foregroundStyle(workout.state == .paused ? .yellow : .red)
      if workout.state == .paused { Text("Pause").foregroundStyle(.yellow) }
      Spacer()
      if !workout.gpsReady {
        Image(systemName: "location.slash").foregroundStyle(.orange)
      }
      Text("R\(workout.snapshot.lapNumber)").foregroundStyle(.secondary)
    }
    .font(.system(size: 11, weight: .semibold))
    .padding(.horizontal, 8)
    .frame(height: 14)
  }
}

struct FieldCell: View {
  enum Size { case huge, large, medium, small, tiny }

  let field: DataField
  let label: String
  let value: FieldValue
  let size: Size

  var body: some View {
    VStack(spacing: 0) {
      Text(label)
        .font(.system(size: labelSize, weight: .semibold))
        .foregroundStyle(.secondary)
        .lineLimit(1)
      HStack(alignment: .firstTextBaseline, spacing: 2) {
        Text(value.text)
          .font(.system(size: valueSize, weight: .semibold, design: .rounded))
          .monospacedDigit()
          .foregroundStyle(color)
          .lineLimit(1)
          .minimumScaleFactor(0.5)
        if !value.unit.isEmpty, size != .tiny {
          Text(value.unit)
            .font(.system(size: labelSize))
            .foregroundStyle(.secondary)
            .lineLimit(1)
        }
      }
    }
    .padding(.horizontal, 2)
  }

  private var color: Color {
    switch value.status {
    case .below: return .blue
    case .above: return .red
    case .inRange: return .green
    case nil: return .primary
    }
  }

  private var valueSize: CGFloat {
    switch size {
    case .huge: return 64
    case .large: return 44
    case .medium: return 32
    case .small: return 26
    case .tiny: return 21
    }
  }

  private var labelSize: CGFloat {
    switch size {
    case .huge, .large: return 13
    case .medium: return 11
    case .small, .tiny: return 10
    }
  }
}

/// The current step of a planned session: what is left, the target and
/// where the athlete stands in it, and what comes next
struct IntervalView: View {
  @Environment(WorkoutManager.self) private var workout

  var body: some View {
    if let status = workout.interval {
      VStack(spacing: 4) {
        HStack {
          Text(status.step.title).font(.headline).foregroundStyle(intensityColor(status.step))
          Spacer()
          Text(status.step.repeatLabel ?? "\(min(status.index, status.count))/\(status.count)")
            .font(.footnote).foregroundStyle(.secondary)
        }
        HStack(alignment: .firstTextBaseline, spacing: 3) {
          Text(status.remainingText)
            .font(.system(size: 44, weight: .semibold, design: .rounded))
            .monospacedDigit()
            .minimumScaleFactor(0.5)
            .lineLimit(1)
          Text(status.remainingUnit).font(.footnote).foregroundStyle(.secondary)
        }
        if let progress = status.progress {
          ProgressView(value: progress).tint(intensityColor(status.step))
        }
        if let target = status.target {
          TargetBar(target: target, current: status.currentText, status: status.status)
        } else if let note = status.step.targetNote {
          Text(note).font(.footnote).foregroundStyle(.secondary)
        }
        Spacer(minLength: 0)
        if let next = status.next {
          Text("Danach: \(next.title)\(next.target.map { " · \($0.rangeText)" } ?? "")")
            .font(.caption2).foregroundStyle(.secondary).lineLimit(1)
        } else if status.finished {
          Text("Einheit beendet – weiter frei").font(.caption2).foregroundStyle(.secondary)
        }
      }
      .padding(.horizontal, 6)
    } else {
      Text("Keine geplanten Schritte").foregroundStyle(.secondary)
    }
  }

  private func intensityColor(_ step: RunStep) -> Color {
    switch step.intensity {
    case "WARMUP", "COOLDOWN": return .blue
    case "REST", "RECOVERY": return .gray
    default: return .orange
    }
  }
}

private struct TargetBar: View {
  let target: StepTarget
  let current: String?
  let status: TargetStatus?

  var body: some View {
    VStack(spacing: 1) {
      HStack {
        Text("Ziel \(target.rangeText)").font(.caption2)
        Spacer()
        Text("\(current ?? "--") \(target.unit)")
          .font(.system(.body, design: .rounded).weight(.semibold))
          .monospacedDigit()
          .foregroundStyle(color)
      }
      HStack(spacing: 2) {
        segment(.below, active: status == .below, color: .blue)
        segment(.inRange, active: status == .inRange, color: .green)
        segment(.above, active: status == .above, color: .red)
      }
      .frame(height: 5)
    }
  }

  private var color: Color {
    switch status {
    case .below: return .blue
    case .above: return .red
    case .inRange: return .green
    case nil: return .primary
    }
  }

  private func segment(_ kind: TargetStatus, active: Bool, color: Color) -> some View {
    RoundedRectangle(cornerRadius: 2).fill(color.opacity(active ? 1 : 0.25))
  }
}

/// The route so far, around the athlete
struct MapPageView: View {
  @Environment(WorkoutManager.self) private var workout
  @State private var position: MapCameraPosition = .userLocation(
    followsHeading: false, fallback: .automatic)

  var body: some View {
    Map(position: $position) {
      if workout.route.count > 1 {
        MapPolyline(coordinates: workout.route)
          .stroke(.orange, lineWidth: 4)
      }
      UserAnnotation()
    }
    .mapStyle(.standard(elevation: .flat, pointsOfInterest: .excludingAll))
    .overlay(alignment: .bottom) {
      let distance = Format.distance(workout.snapshot.distance)
      Text("\(distance.text) \(distance.unit) · \(Format.duration(workout.snapshot.activeTime))")
        .font(.caption2.weight(.semibold))
        .padding(.horizontal, 8)
        .padding(.vertical, 2)
        .background(.black.opacity(0.6), in: Capsule())
        .padding(.bottom, 4)
    }
  }
}

/// Pause, lap, end, water lock
struct ControlsView: View {
  @Binding var selection: Int
  @Environment(WorkoutManager.self) private var workout
  @State private var confirmEnd = false

  var body: some View {
    ScrollView {
      VStack(spacing: 8) {
        HStack(spacing: 8) {
          control(
            workout.state == .paused ? "Weiter" : "Pause",
            symbol: workout.state == .paused ? "play.fill" : "pause.fill", tint: .yellow
          ) {
            if workout.state == .paused { workout.resume() } else { workout.pause() }
            selection = 1
          }
          control(
            workout.hasSession ? "Nächster" : "Runde",
            symbol: workout.hasSession ? "forward.end.fill" : "flag.fill", tint: .blue
          ) {
            workout.lap()
            selection = 1
          }
        }
        HStack(spacing: 8) {
          control("Beenden", symbol: "stop.fill", tint: .red) { confirmEnd = true }
          control("Wassersperre", symbol: "drop.fill", tint: .cyan) {
            WKInterfaceDevice.current().enableWaterLock()
          }
        }
      }
      .padding(.top, 4)
    }
    .confirmationDialog("Aufzeichnung beenden?", isPresented: $confirmEnd) {
      Button("Speichern") { workout.end() }
      Button("Verwerfen", role: .destructive) { workout.discard() }
      Button("Abbrechen", role: .cancel) {}
    }
  }

  private func control(
    _ title: String, symbol: String, tint: Color, action: @escaping () -> Void
  ) -> some View {
    VStack(spacing: 4) {
      Button(action: action) {
        Image(systemName: symbol).font(.title2).frame(maxWidth: .infinity, minHeight: 44)
      }
      .tint(tint)
      Text(title).font(.caption2)
    }
  }
}

/// After the end: the recording's figures
struct SummaryView: View {
  let summary: WorkoutSummary
  @Environment(WorkoutManager.self) private var workout

  var body: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 6) {
        Label("Gespeichert", systemImage: "checkmark.circle.fill").foregroundStyle(.green)
        Text(summary.name).font(.headline)
        row("Zeit", Format.duration(summary.activeTime))
        let distance = Format.distance(summary.distance)
        row("Distanz", "\(distance.text) \(distance.unit)")
        row("Aufstieg", "\(Int(summary.ascent.rounded())) m")
        if let hr = summary.averageHeartRate { row("Puls Ø", "\(Int(hr.rounded())) bpm") }
        if summary.sport.showsPace {
          row("Pace Ø", "\(Format.pace(summary.averageSpeed)) /km")
          if summary.sport.kind == .run {
            row("NGP", "\(Format.pace(summary.normalizedGradedSpeed)) /km")
          }
        } else {
          row("Geschw. Ø", "\(Format.speed(summary.averageSpeed)) km/h")
        }
        Text("Die OpenAthlete-App auf dem iPhone holt das Training aus Apple Health.")
          .font(.footnote).foregroundStyle(.secondary)
        Button("Fertig") { workout.reset() }.padding(.top, 4)
      }
    }
  }

  private func row(_ label: String, _ value: String) -> some View {
    HStack {
      Text(label).foregroundStyle(.secondary)
      Spacer()
      Text(value).monospacedDigit()
    }
    .font(.footnote)
  }
}
