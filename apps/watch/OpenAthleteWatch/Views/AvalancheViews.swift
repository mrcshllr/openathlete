import SwiftUI

/// The bulletins' words on the watch
enum AvalancheText {
  static func ago(_ days: Int) -> String {
    switch days {
    case ...0: return "heute"
    case 1: return "gestern"
    case 2: return "vorgestern"
    default: return "vor \(days) Tagen"
    }
  }

  private static func format(_ template: String) -> DateFormatter {
    let format = DateFormatter()
    format.locale = Locale(identifier: "de_DE")
    format.dateFormat = template
    return format
  }

  private static let dayFormat = format("EE d.M.")
  private static let timeFormat = format("EE HH:mm")

  /// The day a bulletin is for: it ends in its afternoon
  static func day(_ bulletin: AvalancheBulletin) -> String { dayFormat.string(from: bulletin.validTo) }
  static func time(_ date: Date) -> String { timeFormat.string(from: date) }

  static func level(_ level: Int) -> String {
    let names = ["ohne Stufe", "1 gering", "2 mäßig", "3 erheblich", "4 groß", "5 sehr groß"]
    return names.indices.contains(level) ? names[level] : "ohne Stufe"
  }

  static func problem(_ kind: String) -> String {
    let names = [
      "new_snow": "Neuschnee", "wind_slab": "Triebschnee",
      "persistent_weak_layers": "Altschnee", "wet_snow": "Nassschnee",
      "gliding_snow": "Gleitschnee", "cornices": "Wechten",
      "no_distinct_avalanche_problem": "Kein ausgeprägtes Problem",
      "favourable_situation": "Günstige Situation",
    ]
    return names[kind] ?? kind
  }

  static func heights(_ lower: String?, _ upper: String?) -> String {
    func name(_ value: String) -> String { value == "treeline" ? "Waldgrenze" : "\(value) m" }
    switch (lower, upper) {
    case (let lower?, let upper?): return "\(name(lower)) bis \(name(upper))"
    case (let lower?, nil): return "über \(name(lower))"
    case (nil, let upper?): return "unter \(name(upper))"
    default: return "alle Höhen"
    }
  }

  static func period(_ period: String) -> String? {
    ["earlier": "zuerst", "later": "später am Tag"][period]
  }

  /// The warning services' own colours
  static func color(_ level: Int) -> Color {
    let colors: [UInt32] = [0x9A9A9A, 0xCCFF66, 0xFFFF00, 0xFF9900, 0xFF0000, 0xA00000]
    return MapStyle.Color(colors.indices.contains(level) ? colors[level] : colors[0]).color
  }
}

/// The regions of the maps on the watch, each with what holds now
struct AvalancheListView: View {
  private let store = AvalancheStore.shared

  var body: some View {
    TimelineView(.everyMinute) { time in
      List {
        if let problem = store.problem {
          Text(problem).font(.footnote).foregroundStyle(.orange)
        }
        ForEach(store.report?.regions ?? []) { region in
          NavigationLink {
            AvalancheRegionView(region: region)
          } label: {
            row(region, at: time.date)
          }
        }
        if let checkedAt = store.checkedAt {
          Text("Geprüft \(AvalancheText.time(checkedAt))")
            .font(.caption2).foregroundStyle(.secondary).listRowBackground(Color.clear)
        }
      }
    }
    .navigationTitle("Lagebericht")
    .refreshable { await store.refresh() }
    .task { await store.refreshIfOld() }
  }

  private func row(_ region: AvalancheRegion, at date: Date) -> some View {
    let state = store.report?.state(of: region.id, at: date) ?? .none
    return VStack(alignment: .leading, spacing: 2) {
      Text(region.name)
      switch state {
      case .valid(let bulletin): LevelText(level: bulletin.level)
      case .old(_, let days):
        Text("Von \(AvalancheText.ago(days)), abgelaufen").font(.caption2).foregroundStyle(.red)
      case .none:
        Text("Kein aktueller Bericht").font(.caption2).foregroundStyle(.orange)
      }
    }
    .accessibilityElement(children: .combine)
  }
}

private struct LevelText: View {
  let level: Int

  var body: some View {
    HStack(spacing: 4) {
      RoundedRectangle(cornerRadius: 2).fill(AvalancheText.color(level)).frame(width: 9, height: 9)
      Text("Stufe \(AvalancheText.level(level))").font(.caption2).foregroundStyle(.secondary)
    }
  }
}

/// The last bulletins of a region, to read up on the days before
private struct AvalancheRegionView: View {
  let region: AvalancheRegion
  private let store = AvalancheStore.shared

  var body: some View {
    TimelineView(.everyMinute) { time in
      List(store.report?.bulletins(of: region.id) ?? []) { bulletin in
        NavigationLink {
          AvalancheBulletinView(bulletin: bulletin)
        } label: {
          VStack(alignment: .leading, spacing: 2) {
            Text(AvalancheText.day(bulletin))
            LevelText(level: bulletin.level)
            ValidityText(bulletin: bulletin, now: time.date)
          }
          .accessibilityElement(children: .combine)
        }
      }
    }
    .navigationTitle(region.name)
  }
}

private struct ValidityText: View {
  let bulletin: AvalancheBulletin
  let now: Date

  var body: some View {
    if now >= bulletin.validTo {
      Text("Abgelaufen").font(.caption2.weight(.semibold)).foregroundStyle(.red)
    } else if now < bulletin.validFrom {
      Text("Gilt ab \(AvalancheText.time(bulletin.validFrom))").font(.caption2)
        .foregroundStyle(.orange)
    } else {
      Text("Gültig bis \(AvalancheText.time(bulletin.validTo))").font(.caption2)
        .foregroundStyle(.green)
    }
  }
}

/// A whole bulletin, in the warning service's words
private struct AvalancheBulletinView: View {
  let bulletin: AvalancheBulletin

  var body: some View {
    TimelineView(.everyMinute) { time in
      ScrollView {
        VStack(alignment: .leading, spacing: 10) {
          if time.date >= bulletin.validTo {
            Text("Abgelaufen: galt bis \(AvalancheText.day(bulletin)). Nur zum Nachlesen.")
              .font(.footnote.weight(.bold))
              .padding(6)
              .frame(maxWidth: .infinity, alignment: .leading)
              .background(
                Color(red: 0.78, green: 0.05, blue: 0.1), in: RoundedRectangle(cornerRadius: 8))
          } else {
            ValidityText(bulletin: bulletin, now: time.date)
          }
          ForEach(Array(bulletin.dangerRatings.enumerated()), id: \.offset) { _, rating in
            VStack(alignment: .leading, spacing: 1) {
              LevelText(level: rating.level)
              Text(place(rating.lower, rating.upper, rating.period)).font(.caption2)
            }
          }
          ForEach(Array(bulletin.problems.enumerated()), id: \.offset) { _, problem in
            HStack(spacing: 8) {
              if !problem.aspects.isEmpty {
                AspectRose(aspects: problem.aspects).frame(width: 40, height: 40)
              }
              VStack(alignment: .leading, spacing: 1) {
                Text(AvalancheText.problem(problem.kind)).font(.footnote.weight(.semibold))
                Text(place(problem.lower, problem.upper, problem.period)).font(.caption2)
              }
            }
            .accessibilityElement(children: .combine)
          }
          if !bulletin.highlights.isEmpty { Text(bulletin.highlights).font(.footnote.weight(.bold)) }
          text(nil, bulletin.activity)
          text("Schneedecke", bulletin.snowpack)
          text("Tendenz", bulletin.tendency)
          Text(
            (["Quelle: \(bulletin.source.name)", bulletin.source.website, bulletin.source.license]
              as [String?]).compactMap { $0 }.joined(separator: "\n")
          )
          .font(.caption2).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
      }
    }
    .navigationTitle(AvalancheText.day(bulletin))
  }

  private func place(_ lower: String?, _ upper: String?, _ period: String) -> String {
    [AvalancheText.heights(lower, upper), AvalancheText.period(period)].compactMap { $0 }
      .joined(separator: ", ")
  }

  @ViewBuilder
  private func text(_ title: String?, _ text: String) -> some View {
    if !text.isEmpty {
      VStack(alignment: .leading, spacing: 2) {
        if let title { Text(title).font(.footnote.weight(.semibold)) }
        Text(text).font(.footnote)
      }
    }
  }
}

/// The aspects a problem lies on, north at the top
private struct AspectRose: View {
  let aspects: [String]

  var body: some View {
    Canvas { context, size in
      let middle = CGPoint(x: size.width / 2, y: size.height / 2)
      for (index, aspect) in Danger.aspects.enumerated() {
        var slice = Path()
        slice.move(to: middle)
        slice.addArc(
          center: middle, radius: size.width / 2 - 1,
          startAngle: .degrees(Double(index) * 45 - 90 - 22),
          endAngle: .degrees(Double(index) * 45 - 90 + 22), clockwise: false)
        slice.closeSubpath()
        context.fill(slice, with: .color(aspects.contains(aspect) ? .red : .gray.opacity(0.35)))
      }
      context.draw(
        Text("N").font(.system(size: 9, weight: .bold)), at: CGPoint(x: middle.x, y: 7))
    }
    .accessibilityElement()
    .accessibilityLabel(aspects.joined(separator: ", "))
  }
}
