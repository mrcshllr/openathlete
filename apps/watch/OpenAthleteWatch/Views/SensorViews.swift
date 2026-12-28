import SwiftUI

/// The paired sensors, and what else can be connected
struct SensorListView: View {
  private let manager = SensorManager.shared

  var body: some View {
    List {
      ForEach(manager.sensors) { sensor in
        NavigationLink {
          SensorDetailView(id: sensor.id)
        } label: {
          SensorLabel(
            title: sensor.name, symbol: sensor.kind.symbol,
            detail: detail(sensor),
            detailColor: isConnected(sensor) ? .green : .secondary)
        }
      }
      if !manager.missingKinds.isEmpty {
        Section("Hinzufügen") {
          ForEach(manager.missingKinds) { kind in
            NavigationLink {
              SensorSearchView(kind: kind)
            } label: {
              SensorLabel(
                title: kind.title, symbol: kind.symbol, detail: kind.examples,
                detailColor: .secondary)
            }
          }
        }
      }
      SensorProblem()
    }
    .navigationTitle("Sensoren")
    .onAppear { if connectsAll { manager.hold(manager.sensors, for: "list") } }
    .onDisappear { manager.release("list") }
  }

  /// With a sensor of each kind they cannot all be connected at once: one
  /// would look for ever. Each still connects on its page and before a start.
  private var connectsAll: Bool { manager.sensors.count <= SensorManager.maxConnections }

  private func isConnected(_ sensor: Sensor) -> Bool {
    connectsAll && manager.connected.contains(sensor.id)
  }

  private func detail(_ sensor: Sensor) -> String {
    guard connectsAll else { return sensor.kind.title }
    return isConnected(sensor) ? "Verbunden" : "Sucht …"
  }
}

private struct SensorLabel: View {
  let title: String
  let symbol: String
  let detail: String
  let detailColor: Color

  var body: some View {
    Label {
      VStack(alignment: .leading, spacing: 2) {
        Text(title).lineLimit(1)
        Text(detail).font(.caption2).foregroundStyle(detailColor)
      }
    } icon: {
      // The shoe is wider than the icon column and would touch the name
      Image(systemName: symbol).resizable().scaledToFit().frame(width: 24, height: 20)
        .foregroundStyle(.tint)
    }
  }
}

/// Why nothing connects, where Bluetooth itself is the reason
private struct SensorProblem: View {
  var body: some View {
    if let problem = SensorManager.shared.problem {
      Text(problem).font(.footnote).foregroundStyle(.orange)
    }
  }
}

/// The sensors nearby; a tap pairs one and shows its settings
struct SensorSearchView: View {
  let kind: SensorKind
  @State private var added: UUID?
  @Environment(WorkoutManager.self) private var workout
  private let manager = SensorManager.shared

  var body: some View {
    if let added {
      SensorDetailView(id: added)
    } else {
      List {
        ForEach(manager.found) { sensor in
          Button {
            manager.add(sensor, kind: kind)
            added = sensor.id
            // To save the sensor's values in Apple Health
            Task { await workout.requestAuthorization() }
          } label: {
            HStack {
              Text(sensor.name).lineLimit(2)
              Spacer(minLength: 4)
              SignalBars(count: sensor.signal)
            }
          }
        }
        if manager.found.isEmpty, manager.problem == nil {
          HStack(spacing: 8) {
            ProgressView().frame(width: 24)
            Text("Sucht …").foregroundStyle(.secondary)
          }
        }
        SensorProblem()
        Text(hint).font(.footnote).foregroundStyle(.secondary)
          .listRowBackground(Color.clear)
      }
      .navigationTitle(kind.title)
      .onAppear { manager.search(kind) }
      .onDisappear { manager.stopSearch() }
    }
  }

  private var hint: String {
    switch kind {
    case .footPod:
      return "Stryd fehlt? Kurz schütteln und an anderen Uhren und am iPhone trennen."
    case .heartRate: return "Gurt fehlt? Anlegen und die Elektroden anfeuchten."
    case .bike:
      return "Sensor fehlt? Kurbel drehen und am Radcomputer oder iPhone trennen."
    }
  }
}

private struct SignalBars: View {
  let count: Int

  var body: some View {
    HStack(alignment: .bottom, spacing: 2) {
      ForEach(1...4, id: \.self) { bar in
        RoundedRectangle(cornerRadius: 1)
          .fill(.white.opacity(bar <= count ? 1 : 0.3))
          .frame(width: 4, height: 3 + CGFloat(bar) * 3)
      }
    }
    .accessibilityElement()
    .accessibilityLabel("Signal \(count) von 4")
  }
}

/// One sensor: what it is used for, and how the last recording went
struct SensorDetailView: View {
  let id: UUID
  @State private var confirmsRemoval = false
  @Environment(\.dismiss) private var dismiss
  private let manager = SensorManager.shared

  var body: some View {
    List {
      if let sensor = manager.sensors.first(where: { $0.id == id }) {
        Section {
          SensorState(name: stateText(sensor), isReady: manager.connected.contains(id))
            .listRowBackground(Color.clear)
          ForEach(sensor.kind.values) { value in
            Toggle(
              value.title,
              isOn: Binding(
                get: { sensor.uses.contains(value) },
                set: { manager.use(value, $0, of: id) }))
          }
        }
        if let log = manager.logs[id] { SensorLogSection(log: log) }
        Section {
          Button("Entfernen", role: .destructive) { confirmsRemoval = true }
            .confirmationDialog("\(sensor.name) entfernen?", isPresented: $confirmsRemoval) {
              Button("Entfernen", role: .destructive) {
                manager.remove(id)
                dismiss()
              }
            }
        }
      }
      SensorProblem()
    }
    .navigationTitle(manager.sensors.first { $0.id == id }?.name ?? "Sensor")
    .onAppear { manager.hold(manager.sensors.filter { $0.id == id }, for: "detail") }
    .onDisappear { manager.release("detail") }
  }

  private func stateText(_ sensor: Sensor) -> String {
    guard manager.connected.contains(id) else { return "Sucht …" }
    if sensor.kind == .heartRate, let bpm = manager.heartRate { return "\(Int(bpm)) bpm" }
    return "Verbunden"
  }
}

/// Whether the connection held during the last recording
private struct SensorLogSection: View {
  let log: SensorLog

  var body: some View {
    Section("Letzte Aufzeichnung") {
      row("Verbunden", "\(Int((log.connectedShare * 100).rounded(.down))) %")
      row("Abbrüche", "\(log.drops.count)")
      row("Längste Stille", "\(Int(log.longestSilence.rounded())) s")
      row("Werte", log.received.isEmpty ? "keine" : log.received.sorted().joined(separator: ", "))
      ForEach(Array(log.drops.enumerated()), id: \.offset) { _, drop in
        VStack(alignment: .leading, spacing: 2) {
          Text("Bei \(Format.duration(drop.at)), \(Format.duration(drop.duration ?? 0)) lang")
            .monospacedDigit()
          Text(
            (drop.wasActive ? "Display an" : "Display gedimmt oder aus")
              + (drop.reason.map { ", \($0)" } ?? "")
          )
          .foregroundStyle(.secondary)
        }
        .font(.caption2)
      }
    }
  }

  private func row(_ label: String, _ value: String) -> some View {
    HStack {
      Text(label).foregroundStyle(.secondary)
      Spacer()
      Text(value).monospacedDigit().multilineTextAlignment(.trailing)
    }
    .font(.footnote)
  }
}

/// A dot and a line: green once it is there
struct SensorState: View {
  let name: String
  let isReady: Bool

  var body: some View {
    HStack(spacing: 6) {
      Circle().fill(isReady ? .green : .orange).frame(width: 8, height: 8)
      Text(name).font(.footnote).lineLimit(1)
    }
  }
}

/// Before the start: each sensor this sport uses
struct SensorStates: View {
  let sport: Sport
  /// Only the names, during a recording
  var isShort = false
  private let manager = SensorManager.shared

  var body: some View {
    ForEach(manager.sensors(for: sport)) { sensor in
      SensorState(name: text(sensor), isReady: manager.connected.contains(sensor.id))
    }
  }

  private func text(_ sensor: Sensor) -> String {
    if isShort { return sensor.name }
    guard manager.connected.contains(sensor.id) else { return "\(sensor.name) sucht …" }
    if sensor.kind == .heartRate, let bpm = manager.heartRate {
      return "\(sensor.name) · \(Int(bpm)) bpm"
    }
    return "\(sensor.name) bereit"
  }
}

// MARK: - During the recording

/// A sensor lost or back, for some seconds over the top of the page
struct SensorNotice: Identifiable {
  let id = UUID()
  var sensor: Sensor
  var isConnected: Bool

  var detail: String {
    if isConnected { return "Misst jetzt mit" }
    if sensor.kind == .heartRate { return "Puls jetzt von der Uhr" }
    if sensor.kind == .bike {
      return sensor.uses.contains(.power) ? "Keine Leistung" : "Keine Kadenz"
    }
    if sensor.uses.contains(.pace) || sensor.uses.contains(.distance) {
      return "Pace jetzt vom GPS"
    }
    return sensor.uses.contains(.power) ? "Keine Leistung" : "Kadenz jetzt von der Uhr"
  }
}

struct SensorNoticeBanner: View {
  let notice: SensorNotice
  let onDismiss: () -> Void

  var body: some View {
    HStack(spacing: 8) {
      Image(
        systemName: notice.isConnected
          ? "checkmark.circle.fill" : "antenna.radiowaves.left.and.right.slash")
      VStack(alignment: .leading, spacing: 0) {
        Text("\(notice.sensor.name) \(notice.isConnected ? "verbunden" : "getrennt")")
          .font(.footnote.weight(.semibold)).lineLimit(1)
        Text(notice.detail).font(.caption2).foregroundStyle(.white)
      }
      Spacer(minLength: 0)
    }
    .foregroundStyle(notice.isConnected ? .green : .orange)
    .padding(8)
    .background(
      Color(white: 0.16), in: RoundedRectangle(cornerRadius: 12))
    .padding(.horizontal, 6)
    .onTapGesture(perform: onDismiss)
  }
}
