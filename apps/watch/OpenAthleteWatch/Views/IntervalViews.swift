import SwiftUI

/// The current step of a planned session: what it asks for and where the
/// athlete stands on it, the sport's own values, and what comes next. A
/// recovery has a page of its own form: the time left and the step to come.
/// A tap opens the list of all steps.
struct IntervalPageView: View {
  let onShowSteps: () -> Void
  @Environment(WorkoutManager.self) private var workout
  @Environment(\.isPageShown) private var isShown

  var body: some View {
    let values = workout.pageValues(shown: isShown)
    GeometryReader { geometry in
      Group {
        if let status = values.interval {
          if status.finished {
            finished
          } else if status.step.isRecovery {
            RecoveryView(status: status, snapshot: values.snapshot)
          } else {
            StepView(
              status: status, snapshot: values.snapshot, settings: workout.settings)
          }
        }
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .contentShape(Rectangle())
      .onTapGesture(perform: onShowSteps)
      .accessibilityAddTraits(.isButton)
      .accessibilityHint("Alle Schritte anzeigen")
      .overlay(alignment: .topLeading) {
        StatusLine().offset(x: 28, y: -(geometry.safeAreaInsets.top * 0.5 + 7))
      }
    }
    // Above the page dots
    .padding(.bottom, 8)
    .ignoresSafeArea(edges: .bottom)
  }

  private var finished: some View {
    VStack(spacing: 6) {
      Image(systemName: "checkmark.circle.fill").font(.largeTitle).foregroundStyle(.green)
      Text("Einheit geschafft").font(.headline)
      Text("Die Aufzeichnung läuft weiter").font(.footnote).foregroundStyle(.secondary)
    }
  }
}

/// A step with something to do
private struct StepView: View {
  let status: IntervalStatus
  let snapshot: MetricsSnapshot
  let settings: SportSettings

  var body: some View {
    VStack(spacing: 4) {
      HStack(alignment: .firstTextBaseline, spacing: 6) {
        Text(status.step.numberedTitle)
          .foregroundStyle(intensityColor(status.step.intensity))
        Spacer(minLength: 0)
        Text(goal).foregroundStyle(status.target == nil ? .secondary : .primary)
      }
      .font(.system(size: 15, weight: .semibold))
      .lineLimit(1)
      .minimumScaleFactor(0.6)
      .padding(.horizontal, 8)
      if let target = status.target {
        TargetBar(target: target, value: status.value, status: status.status)
          .padding(.horizontal, 8)
      }
      MapValuesGrid(
        fields: Self.fields(settings.intervalValues, target: status.target, snapshot: snapshot),
        snapshot: snapshot, interval: status, ngpMinutes: settings.ngpMinutes,
        coloured: settings.colouredValues ?? false)
      NextStepLine(next: status.next)
    }
  }

  private var goal: String {
    if let target = status.target { return "\(target.rangeText) \(target.unit)" }
    return status.step.targetNote ?? "\(status.index)/\(status.count)"
  }

  /// With a pulse to hold, the measure of the step is the pulse: a field for
  /// the pulse beside it would show the same figure twice, so it gives way
  /// to the pace
  static func fields(
    _ fields: [DataField], target: StepTarget?, snapshot: MetricsSnapshot
  ) -> [DataField] {
    guard target?.kind == .heartRate, fields.contains(.stepValue) else { return fields }
    return fields.map { $0 == .heartRate ? (snapshot.showsPace ? .pace : .speed) : $0 }
  }
}

/// The time to rest, large, and what to be ready for
private struct RecoveryView: View {
  let status: IntervalStatus
  let snapshot: MetricsSnapshot

  var body: some View {
    GeometryReader { geometry in
      let height = geometry.size.height
      VStack(spacing: 3) {
        Text(status.step.numberedTitle)
          .font(.system(size: 15, weight: .semibold))
          .foregroundStyle(intensityColor(status.step.intensity))
          .lineLimit(1)
        HStack(alignment: .firstTextBaseline, spacing: 3) {
          Text(status.remainingText)
            .font(.system(size: height * 0.34, weight: .semibold, design: .rounded))
            .monospacedDigit()
            .lineLimit(1)
            .minimumScaleFactor(0.4)
          if !status.remainingUnit.isEmpty {
            Text(status.remainingUnit).font(.footnote).foregroundStyle(.secondary)
          }
        }
        .frame(height: height * 0.32)
        if let progress = status.progress {
          ProgressView(value: progress)
            .tint(intensityColor(status.step.intensity))
            .padding(.horizontal, 14)
        }
        MapValuesGrid(
          fields: [.heartRate, status.target?.kind == .heartRate ? .stepNumber : .stepValue],
          snapshot: snapshot, interval: status, ngpMinutes: 5)
        if let next = status.next { upcoming(next) }
      }
    }
  }

  private func upcoming(_ next: RunStep) -> some View {
    VStack(spacing: 0) {
      Text("Danach \(next.title) \(next.durationText)")
        .foregroundStyle(intensityColor(next.intensity))
      if let target = next.target {
        Text("\(target.rangeText) \(target.unit)")
      } else if let note = next.targetNote {
        Text(note)
      }
    }
    .font(.system(size: 14, weight: .semibold))
    .lineLimit(1)
    .minimumScaleFactor(0.7)
    .padding(.vertical, 4)
    .frame(maxWidth: .infinity)
    .background(
      intensityColor(next.intensity).opacity(0.2), in: RoundedRectangle(cornerRadius: 12))
    .padding(.horizontal, 20)
    .padding(.bottom, 4)
  }
}

private struct NextStepLine: View {
  let next: RunStep?

  var body: some View {
    Group {
      if let next {
        Text("Danach ").foregroundColor(.white.opacity(0.7))
          + Text("\(next.title) \(next.durationText)").foregroundColor(intensityColor(next.intensity))
      } else {
        Text("Letzter Schritt").foregroundColor(.white.opacity(0.7))
      }
    }
    .font(.system(size: 13, weight: .semibold))
    .lineLimit(1)
    .minimumScaleFactor(0.7)
    // Between the display's round corners
    .padding(.horizontal, 24)
  }
}

/// Too easy, on target, too hard, with a mark where the athlete is. The
/// active part is lit, so the colour is not the only signal.
private struct TargetBar: View {
  let target: StepTarget
  let value: Double?
  let status: TargetStatus?

  var body: some View {
    GeometryReader { geometry in
      let width = geometry.size.width - 6
      let side = (1 - StepTarget.barTarget) / 2
      HStack(spacing: 3) {
        segment(.below).frame(width: width * side)
        segment(.inRange).frame(width: width * StepTarget.barTarget)
        segment(.above).frame(width: width * side)
      }
      .overlay(alignment: .leading) {
        if let value, status != nil {
          Capsule()
            .fill(.white)
            .frame(width: 4, height: geometry.size.height + 6)
            .padding(2)
            .background(.black, in: Capsule())
            .offset(x: (geometry.size.width - 8) * target.position(value))
        }
      }
    }
    .frame(height: 10)
    .padding(.vertical, 2)
    .accessibilityElement()
    .accessibilityLabel("Zielbereich")
    .accessibilityValue(target.advice(status))
  }

  private func segment(_ kind: TargetStatus) -> some View {
    RoundedRectangle(cornerRadius: 3).fill(statusColor(kind).opacity(status == kind ? 1 : 0.3))
  }
}

// MARK: - All steps

/// The steps of the session under way; a tap goes to one
struct StepListView: View {
  @Environment(WorkoutManager.self) private var workout
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    let steps = workout.plannedSteps
    let current = workout.interval.flatMap { $0.finished ? nil : $0.index - 1 }
    ScrollViewReader { proxy in
      List {
        SessionProfileView(steps: steps, sport: workout.sport, current: current ?? steps.count)
          .frame(height: 30)
          .listRowBackground(Color.clear)
        ForEach(Array(steps.enumerated()), id: \.offset) { index, step in
          Button {
            if index != current { workout.jump(to: index) }
            dismiss()
          } label: {
            StepLine(step: step)
          }
          // A pause stands still, its steps too
          .disabled(workout.state != .running && index != current)
          .listRowBackground(
            RoundedRectangle(cornerRadius: 10)
              .fill(
                index == current
                  ? intensityColor(step.intensity).opacity(0.35) : Color.white.opacity(0.12)))
          .accessibilityAddTraits(index == current ? .isSelected : [])
          .id(index)
        }
      }
      .onAppear {
        if let current { proxy.scrollTo(current, anchor: .center) }
      }
    }
  }
}

/// A step in a line: what, how long, and how hard
struct StepLine: View {
  let step: RunStep

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      HStack(alignment: .firstTextBaseline) {
        Text(step.numberedTitle).foregroundStyle(intensityColor(step.intensity))
        Spacer(minLength: 4)
        Text(step.durationText).monospacedDigit()
      }
      .font(.footnote.weight(.semibold))
      .lineLimit(1)
      .minimumScaleFactor(0.7)
      if let target = step.target {
        Text("\(target.rangeText) \(target.unit)").font(.caption2).foregroundStyle(.secondary)
      } else if let note = step.targetNote {
        Text(note).font(.caption2).foregroundStyle(.secondary)
      }
      if !step.note.isEmpty {
        Text(step.note).font(.caption2).foregroundStyle(.secondary).lineLimit(2)
      }
    }
  }
}

// MARK: - Before the start

/// The session's course: long steps wide, hard ones high
struct SessionProfileView: View {
  let steps: [RunStep]
  let sport: Sport
  /// The steps before it are done, and dim
  var current = 0

  var body: some View {
    let bars = SessionProfile.bars(steps, sport: sport)
    let total = bars.reduce(0) { $0 + $1.seconds }
    Canvas { context, size in
      guard total > 0 else { return }
      // Many short steps leave no room for gaps
      let gap: CGFloat = bars.count > 60 ? 0 : 1
      let width = size.width - gap * CGFloat(bars.count - 1)
      var x: CGFloat = 0
      for (index, bar) in bars.enumerated() {
        let step = CGRect(
          x: x, y: size.height * (1 - bar.height), width: width * bar.seconds / total,
          height: size.height * bar.height)
        context.fill(
          Path(step),
          with: .color(
            intensityColor(steps[index].intensity).opacity(index < current ? 0.4 : 1)))
        x += step.width + gap
      }
    }
    .accessibilityLabel("Verlauf der Einheit, \(steps.count) Schritte")
  }
}

/// The steps as they were planned: a repeat once, with its count
struct PlannedStepList: View {
  let steps: [PlannedStep]
  let profile: AthleteProfile?

  var body: some View {
    VStack(alignment: .leading, spacing: 5) {
      ForEach(Array(steps.enumerated()), id: \.offset) { _, planned in
        switch planned {
        case .step(let step):
          StepLine(step: RunStep(step, profile: profile, repeatLabel: nil))
        case .repeatBlock(let count, let children):
          VStack(alignment: .leading, spacing: 3) {
            Text("\(count) ×").font(.footnote.weight(.bold))
            AnyView(PlannedStepList(steps: children, profile: profile)).padding(.leading, 12)
          }
        }
      }
    }
  }
}

/// A planned session in the start list
struct PlannedSessionLink: View {
  let session: PlannedSession
  /// Nil for today
  let day: String?

  var body: some View {
    let sport = Sport.from(server: session.sport) ?? .running
    let steps = RunStep.flatten(
      session.steps, profile: AthleteProfile(today: Account.shared.today, sport: sport))
    NavigationLink {
      PreStartView(sport: sport, session: session)
    } label: {
      VStack(alignment: .leading, spacing: 2) {
        if let day { Text(day).font(.caption2).foregroundStyle(.secondary) }
        Label(session.name, systemImage: sport.symbol).lineLimit(2)
        Text(details(steps.count)).font(.footnote).foregroundStyle(.secondary)
        if steps.count > 1 {
          SessionProfileView(steps: steps, sport: sport).frame(height: 18)
        }
      }
    }
  }

  private func details(_ count: Int) -> String {
    var parts: [String] = []
    if let duration = session.goalDuration, duration > 0 {
      parts.append("\(Int((duration / 60).rounded())) min")
    }
    if count > 1 { parts.append("\(count) Schritte") }
    return parts.joined(separator: " · ")
  }
}
