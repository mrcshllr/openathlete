import CoreLocation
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
    #if DEBUG
      // Tells the UI tests which page the crown turned to
      .overlay(alignment: .topLeading) {
        if WorkoutManager.isDemo {
          Text("page-\(selection)").font(.system(size: 6)).allowsHitTesting(false)
        }
      }
    #endif
    .overlay {
      if let result = workout.stepSummary {
        StepSummaryOverlay(
          result: result, next: workout.interval?.finished == false ? workout.interval?.step : nil,
          onDismiss: { workout.dismissStepSummary() })
      } else if let seconds = workout.countdown {
        CountdownOverlay(seconds: seconds)
      }
    }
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
    // Variant C: on every page of a planned session, the frame says whether
    // the athlete is on target, without turning to the interval page
    .overlay {
      if let interval = workout.interval, !interval.finished, interval.target != nil,
        let status = interval.status
      {
        RoundedRectangle(cornerRadius: 34, style: .continuous)
          .strokeBorder(statusColor(status), lineWidth: 4)
          .ignoresSafeArea()
          .allowsHitTesting(false)
      }
    }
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

/// Blue too easy, green on target, red too hard: one meaning everywhere
func statusColor(_ status: TargetStatus?) -> Color {
  switch status {
  case .below: return .blue
  case .above: return .red
  case .inRange: return .green
  case nil: return .primary
  }
}

func intensityColor(_ intensity: String) -> Color {
  switch intensity {
  case "WARMUP", "COOLDOWN": return .blue
  case "REST", "RECOVERY": return .gray
  default: return .orange
  }
}

/// The current step of a planned session (variant B): the value against the
/// target, large and coloured, what to do in a word, the zone bar, what is
/// left and what comes next
struct IntervalView: View {
  @Environment(WorkoutManager.self) private var workout

  var body: some View {
    if let status = workout.interval {
      VStack(spacing: 3) {
        HStack {
          Text(status.step.title).font(.headline).foregroundStyle(intensityColor(status.step.intensity))
          Spacer()
          Text(status.step.repeatLabel ?? "\(min(status.index, status.count))/\(status.count)")
            .font(.footnote).foregroundStyle(.secondary)
        }
        if let target = status.target {
          HStack(alignment: .firstTextBaseline, spacing: 4) {
            Text(status.currentText ?? "--")
              .font(.system(size: 40, weight: .semibold, design: .rounded))
              .monospacedDigit()
              .foregroundStyle(statusColor(status.status))
              .lineLimit(1)
              .minimumScaleFactor(0.5)
            Text(target.unit).font(.footnote).foregroundStyle(.secondary)
            Spacer(minLength: 0)
          }
          HStack {
            Text(target.advice(status.status))
              .font(.footnote.weight(.semibold))
              .foregroundStyle(statusColor(status.status))
            Spacer()
          }
          ZoneBar(target: target, status: status.status)
        } else if let note = status.step.targetNote {
          Text(note).font(.footnote).foregroundStyle(.secondary)
        }
        Spacer(minLength: 0)
        HStack(alignment: .firstTextBaseline, spacing: 3) {
          Text(status.remainingText)
            .font(.system(size: status.target == nil ? 40 : 22, weight: .semibold, design: .rounded))
            .monospacedDigit()
            .lineLimit(1)
            .minimumScaleFactor(0.5)
          Text(status.remainingUnit.isEmpty ? (status.finished ? "" : "Rest") : status.remainingUnit)
            .font(.caption2).foregroundStyle(.secondary)
          Spacer(minLength: 0)
        }
        if let progress = status.progress {
          ProgressView(value: progress).tint(intensityColor(status.step.intensity))
        }
        if let next = status.next {
          Text("Danach: \(next.title)\(next.target.map { " · \($0.rangeText)" } ?? "")")
            .font(.caption2).foregroundStyle(.secondary).lineLimit(1)
            .frame(maxWidth: .infinity, alignment: .leading)
        } else if status.finished {
          Text("Einheit beendet – weiter frei").font(.caption2).foregroundStyle(.secondary)
        }
      }
      .padding(.horizontal, 6)
    } else {
      Text("Keine geplanten Schritte").foregroundStyle(.secondary)
    }
  }
}

/// Too easy, on target, too hard: the active part lit, the others dim, with
/// the limits under it (easy side left)
private struct ZoneBar: View {
  let target: StepTarget
  let status: TargetStatus?

  var body: some View {
    GeometryReader { geometry in
      // The target in the middle, a little wider than the two sides
      let unit = max(0, (geometry.size.width - 6) / 3.3)
      VStack(spacing: 1) {
        HStack(spacing: 3) {
          segment(.below, color: .blue).frame(width: unit)
          segment(.inRange, color: .green).frame(width: unit * 1.3)
          segment(.above, color: .red).frame(width: unit)
        }
        .frame(height: 10)
        HStack(spacing: 3) {
          Text(target.lowText).frame(width: unit + 14, alignment: .trailing)
          Spacer(minLength: 0)
          Text(target.highText).frame(width: unit + 14, alignment: .leading)
        }
        .font(.caption2)
        .foregroundStyle(.secondary)
        .lineLimit(1)
      }
    }
    .frame(height: 26)
  }

  private func segment(_ kind: TargetStatus, color: Color) -> some View {
    RoundedRectangle(cornerRadius: 3).fill(color.opacity(status == kind ? 1 : 0.25))
  }
}

/// The step just finished (variant D), over any page for 5 s; a tap closes
struct StepSummaryOverlay: View {
  let result: StepResult
  let next: RunStep?
  let onDismiss: () -> Void

  var body: some View {
    VStack(alignment: .leading, spacing: 3) {
      Text("\(result.step.title) fertig")
        .font(.footnote.weight(.semibold))
        .foregroundStyle(intensityColor(result.step.intensity))
      if let target = result.step.target {
        HStack(alignment: .firstTextBaseline, spacing: 3) {
          Text(result.averageText)
            .font(.system(size: 34, weight: .semibold, design: .rounded))
            .monospacedDigit()
          Text(target.unit).font(.caption2).foregroundStyle(.secondary)
        }
        Text("Ziel \(target.rangeText)").font(.caption2).foregroundStyle(.secondary)
        if let share = result.inTarget {
          Text("\(Int((share * 100).rounded())) % im Ziel")
            .font(.footnote.weight(.semibold))
            .foregroundStyle(share >= 0.67 ? .green : share >= 0.34 ? .yellow : .red)
        }
      } else {
        Text(Format.duration(result.duration))
          .font(.system(size: 34, weight: .semibold, design: .rounded))
          .monospacedDigit()
      }
      Divider().padding(.vertical, 2)
      if let next {
        Text("Danach").font(.caption2).foregroundStyle(.secondary)
        Text(next.title).font(.footnote.weight(.semibold))
        if let target = next.target {
          Text("\(target.rangeText) \(target.unit)").font(.caption2).foregroundStyle(.secondary)
        }
      } else {
        Text("Einheit geschafft").font(.footnote.weight(.semibold))
      }
    }
    .padding(10)
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    .background(.black)
    .onTapGesture(perform: onDismiss)
  }
}

/// 3, 2, 1 before a timed step ends
struct CountdownOverlay: View {
  let seconds: Int

  var body: some View {
    Text("\(seconds)")
      .font(.system(size: 90, weight: .bold, design: .rounded))
      .foregroundStyle(.white)
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .background(.black.opacity(0.55))
      .allowsHitTesting(false)
  }
}

/// The map: OpenTopoMap tiles, the track and the position, north up. A tap
/// changes the zoom; the Digital Crown keeps turning the pages, as on the
/// other pages.
struct MapPageView: View {
  @Environment(WorkoutManager.self) private var workout
  @State private var zoomIndex = 0

  /// About 200 m, 850 m and 3.4 km across the screen at 47° north
  private static let zooms = [17, 15, 13]

  var body: some View {
    let zoom = min(Self.zooms[zoomIndex], TileStore.shared.source.maxZoom)
    ZStack {
      if let here = workout.position ?? workout.route.last {
        TileMapView(center: here, track: workout.route, zoom: zoom)
          // Down to the edge of the display, as the data pages
          .ignoresSafeArea(edges: .bottom)
          .overlay(alignment: .topLeading) {
            GeometryReader { geometry in
              Text(Self.width(geometry.size.width, latitude: here.latitude, zoom: zoom))
                .font(.system(size: 11, weight: .semibold))
                .padding(.horizontal, 5)
                .background(.black.opacity(0.55), in: Capsule())
                .padding(.leading, 6)
                .padding(.top, 2)
            }
          }
      } else {
        VStack(spacing: 6) {
          Image(systemName: "location.slash").font(.title2)
          Text("Warte auf GPS").font(.footnote)
        }
        .foregroundStyle(.secondary)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
      }
    }
    .contentShape(Rectangle())
    .onTapGesture { zoomIndex = (zoomIndex + 1) % Self.zooms.count }
    .overlay(alignment: .bottom) {
      VStack(spacing: 1) {
        // A grey map says why it is grey
        if let problem = TileStore.shared.problem {
          Text(problem)
            .font(.system(size: 11, weight: .semibold))
            .padding(.horizontal, 6)
            .background(.orange, in: Capsule())
            .foregroundStyle(.black)
        }
        let distance = Format.distance(workout.snapshot.distance)
        Text("\(distance.text) \(distance.unit) · \(Format.duration(workout.snapshot.activeTime))")
          .font(.caption2.weight(.semibold))
          .padding(.horizontal, 8)
          .padding(.vertical, 2)
          .background(.black.opacity(0.6), in: Capsule())
        // Shown at all times, as the tiles' licence asks
        Text(TileStore.shared.source.attribution)
          .font(.system(size: 8))
          .foregroundStyle(.black)
          .padding(.horizontal, 3)
          .background(.white.opacity(0.7), ignoresSafeAreaEdges: [])
          .frame(maxWidth: .infinity, alignment: .trailing)
      }
    }
  }

  /// What the screen spans, for the label in the corner
  private static func width(_ points: CGFloat, latitude: Double, zoom: Int) -> String {
    let metres =
      WebMercator.metresPerPoint(latitude: latitude, zoom: zoom, tileSize: TileMapView.tileSize)
      * Double(points)
    if metres >= 1000 { return String(format: "%.1f km", metres / 1000) }
    return "\(Int((metres / 50).rounded() * 50)) m"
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
        if let score = summary.executionScore {
          Divider()
          HStack {
            Text("Umsetzung").foregroundStyle(.secondary)
            Spacer()
            Text("\(Int((score * 100).rounded())) %")
              .fontWeight(.semibold)
              .foregroundStyle(score >= 0.67 ? .green : score >= 0.34 ? .yellow : .red)
          }
          .font(.footnote)
          // The work steps: the ones the session is for
          ForEach(summary.stepResults.filter { $0.step.target != nil && $0.weight == 1 }) { result in
            HStack(spacing: 4) {
              Text(result.step.repeatLabel ?? result.step.title)
                .foregroundStyle(.secondary)
                .frame(width: 34, alignment: .leading)
              Text("\(result.averageText) \(result.step.target?.unit ?? "")").monospacedDigit()
              Spacer()
              if let share = result.inTarget {
                Text("\(Int((share * 100).rounded())) %")
                  .foregroundStyle(share >= 0.67 ? .green : share >= 0.34 ? .yellow : .red)
              }
            }
            .font(.caption2)
          }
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
