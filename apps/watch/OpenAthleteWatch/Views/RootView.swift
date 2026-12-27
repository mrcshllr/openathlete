import SwiftUI

/// The start: today's planned sessions, the sports, settings and account.
/// During a recording, the workout's pages instead.
struct RootView: View {
  @Environment(WorkoutManager.self) private var workout
  @Environment(Account.self) private var account
  @Environment(SettingsStore.self) private var settings
  @Environment(\.scenePhase) private var scenePhase

  var body: some View {
    Group {
      if workout.isRecording {
        WorkoutView()
      } else if workout.state == .saved, let summary = workout.summary {
        SummaryView(summary: summary)
      } else {
        StartList()
      }
    }
    .task {
      #if DEBUG
        if WorkoutManager.isDemo {
          workout.startDemo()
          return
        }
      #endif
      await workout.requestAuthorization()
      await account.refreshToday()
      await account.applyCorrections()
    }
    // Each time the app opens, for what changed in the OpenAthlete app
    .onChange(of: scenePhase, initial: true) { _, phase in
      if phase == .active {
        Task { await account.syncSettings() }
        Task { await RouteStore.shared.refresh() }
      }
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
        if !account.sessionsToday.isEmpty {
          Section("Heute geplant") {
            ForEach(account.sessionsToday) { session in
              let sport = Sport.from(server: session.sport) ?? .running
              NavigationLink {
                PreStartView(sport: sport, session: session)
              } label: {
                VStack(alignment: .leading, spacing: 2) {
                  Label(session.name, systemImage: sport.symbol).lineLimit(2)
                  if let duration = session.goalDuration, duration > 0 {
                    Text(Format.duration(duration)).font(.footnote).foregroundStyle(.secondary)
                  }
                }
              }
            }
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
        Section {
          NavigationLink {
            RouteListView()
          } label: {
            Label("Routen", systemImage: "map")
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
  @State private var routeId: Int?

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
        Button {
          workout.start(
            sport: sport, planned: session, route: routeId.flatMap(RouteStore.shared.route))
        } label: {
          Label("Start", systemImage: "play.fill").frame(maxWidth: .infinity)
        }
        .buttonStyle(.borderedProminent)
        .tint(.green)

        RouteChoice(sport: sport, routeId: $routeId)

        if let session {
          let steps = RunStep.flatten(session.steps, profile: nil)
          if !steps.isEmpty {
            VStack(alignment: .leading, spacing: 4) {
              ForEach(Array(steps.enumerated()), id: \.offset) { _, step in
                StepLine(step: step)
              }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
          }
          if !session.description.isEmpty {
            Text(session.description).font(.footnote).foregroundStyle(.secondary)
          }
        }
      }
    }
    .onAppear { workout.warmUp() }
    .onDisappear { if !workout.isRecording { workout.coolDown() } }
  }
}

struct StepLine: View {
  let step: RunStep

  var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: 4) {
      Text(step.repeatLabel ?? "").font(.caption2).foregroundStyle(.secondary)
        .frame(width: 26, alignment: .leading)
      VStack(alignment: .leading, spacing: 0) {
        Text("\(step.title) · \(durationText)").font(.caption)
        if let target = step.target {
          Text("\(target.rangeText) \(target.unit)").font(.caption2).foregroundStyle(.secondary)
        } else if let note = step.targetNote {
          Text(note).font(.caption2).foregroundStyle(.secondary)
        }
      }
    }
  }

  private var durationText: String {
    switch step.duration {
    case .time(let seconds): return Format.duration(seconds)
    case .distance(let meters):
      let value = Format.distance(meters)
      return "\(value.text) \(value.unit)"
    case .calories(let kcal): return "\(Int(kcal)) kcal"
    case .heartRateBelow(let bpm): return "bis Puls < \(Int(bpm))"
    case .heartRateAbove(let bpm): return "bis Puls > \(Int(bpm))"
    case .lapButton: return "bis Rundentaste"
    }
  }
}
