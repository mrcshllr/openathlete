import SwiftUI

/// A recording that a crash or a restart of the watch cut short: on the start
/// screen until the athlete has decided about it
struct InterruptedLink: View {
  let recording: StoredRecording

  var body: some View {
    NavigationLink {
      InterruptedView(recording: recording)
    } label: {
      Label {
        VStack(alignment: .leading, spacing: 2) {
          Text(recording.title)
          Text(recording.figures).font(.caption2).foregroundStyle(.secondary)
        }
      } icon: {
        Image(systemName: "exclamationmark.arrow.circlepath").foregroundStyle(.orange)
      }
    }
  }
}

struct InterruptedView: View {
  let recording: StoredRecording
  @Environment(WorkoutManager.self) private var workout
  @State private var asksToForget = false

  /// Later, it is another workout
  private var canGoOn: Bool { Date().timeIntervalSince(recording.end) < 6 * 3600 }

  var body: some View {
    ScrollView {
      VStack(spacing: 8) {
        Text(recording.title).font(.headline).multilineTextAlignment(.center)
        Text(recording.setup.start, format: .dateTime.weekday().day().month().hour().minute())
          .font(.footnote).foregroundStyle(.secondary)
        Text(recording.figures).font(.footnote)
        if canGoOn {
          Button {
            workout.goOn(with: recording)
          } label: {
            Label("Fortsetzen", systemImage: "play.fill").frame(maxWidth: .infinity)
          }
          .buttonStyle(.borderedProminent)
          .tint(.green)
          Text("Die Zeit seit dem Abbruch zählt als Pause.")
            .font(.caption2).foregroundStyle(.secondary).multilineTextAlignment(.center)
        }
        Button {
          Task { await workout.keep(recording) }
        } label: {
          Label("Speichern", systemImage: "square.and.arrow.down").frame(maxWidth: .infinity)
        }
        Button(role: .destructive) {
          asksToForget = true
        } label: {
          Label("Verwerfen", systemImage: "trash").frame(maxWidth: .infinity)
        }
      }
    }
    .confirmationDialog("Aufzeichnung verwerfen?", isPresented: $asksToForget) {
      Button("Verwerfen", role: .destructive) { workout.forget(recording) }
      Button("Abbrechen", role: .cancel) {}
    }
  }
}

extension StoredRecording {
  var title: String { setup.session?.name ?? setup.sport.title }

  /// "42:10 · 8,42 km"
  var figures: String {
    let way = Format.distance(distance)
    return "\(Format.duration(activeTime)) · \(way.text) \(way.unit)"
  }
}
