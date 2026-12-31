import SwiftUI

/// The zones' colours, told apart by lightness too. With more than five
/// zones (Coggan's seven) two more follow.
private let zoneColors: [Color] = [
  Color(red: 0.50, green: 0.35, blue: 0.88), Color(red: 0.09, green: 0.63, blue: 0.85),
  Color(red: 0.04, green: 0.50, blue: 0.28), Color(red: 0.82, green: 0.56, blue: 0.00),
  Color(red: 0.84, green: 0.18, blue: 0.24), Color(red: 0.88, green: 0.45, blue: 0.72),
  Color(red: 0.75, green: 0.75, blue: 0.78),
]
func zoneColor(_ index: Int) -> Color {
  zoneColors[max(0, min(index, zoneColors.count - 1))]
}

/// The same as the colour of a figure: the darker ones are too dark for one
func zoneInk(_ index: Int) -> Color {
  switch index {
  case 0: return Color(red: 0.68, green: 0.56, blue: 1.00)
  case 2: return Color(red: 0.25, green: 0.78, blue: 0.46)
  case 3: return Color(red: 1.00, green: 0.72, blue: 0.16)
  case 4: return Color(red: 1.00, green: 0.40, blue: 0.44)
  default: return zoneColor(index)
  }
}

let accent = Color(red: 0.09, green: 0.63, blue: 0.85)
private let track = Color(white: 0.2)

extension DataField {
  /// The colour of the quantity, when the athlete wants the values coloured.
  /// The target's blue, green and red still win where there is a target.
  var tint: Color {
    let categories = self.categories
    if categories.contains(.heartRate) { return Color(red: 1.00, green: 0.42, blue: 0.40) }
    if categories.contains(.power) { return Color(red: 0.78, green: 0.61, blue: 1.00) }
    if categories.contains(.altitude) { return Color(red: 0.37, green: 0.83, blue: 0.54) }
    if categories.contains(.pace) || categories.contains(.speed) || self == .lapBars {
      return Color(red: 0.31, green: 0.76, blue: 0.94)
    }
    if self != .stepRemaining, categories.contains(.time) {
      return Color(red: 1.00, green: 0.82, blue: 0.25)
    }
    return .primary
  }
}

/// A figure with a picture. In a wide, high cell the picture leads; in half
/// a row it is a strip under the figure.
struct GraphicCell: View {
  let field: DataField
  let label: String
  let value: FieldValue
  let snapshot: MetricsSnapshot
  let interval: IntervalStatus?
  let size: CGSize
  var tint: Color = .primary
  var style: FieldStyle? = nil

  var body: some View {
    Group {
      if size.width >= 140 { large } else { compact }
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(field.title)
    .accessibilityValue("\(value.text) \(value.unit)")
  }

  // MARK: - Half a row

  private var compact: some View {
    // The same for every picture, so that the labels of a row stand level
    let strip = max(11, size.height * 0.24)
    let figure = CGSize(width: size.width, height: size.height - strip - 6)
    return VStack(spacing: 2) {
      if style?.isGraph == true { compactPicture } else { compactFigure(figure, strip: strip) }
    }
  }

  /// The picture alone, under the field's name
  private var compactPicture: some View {
    let font = FieldCell.labelSize(size)
    return VStack(spacing: 3) {
      Text(name)
        .font(.system(size: font, weight: .semibold))
        .foregroundStyle(.white.opacity(0.8))
        .lineLimit(1)
        .minimumScaleFactor(0.6)
      picture(compact: true)
        .frame(width: size.width - 14, height: max(11, size.height - font * 1.2 - 12))
    }
  }

  @ViewBuilder private func compactFigure(_ figure: CGSize, strip: CGFloat) -> some View {
    Group {
      FieldCell(
        field: field, label: name, value: FieldValue(text: value.text, unit: nameSaysUnit ? "" : value.unit),
        size: figure, tint: tint,
        // As high as the cell allows, for level labels beside a shorter figure
        rowFigure: FieldCell.valueSize("0", in: figure))
      picture(compact: true)
        .frame(width: size.width * 0.66, height: strip)
    }
  }

  // MARK: - A whole row

  /// Drawn over the width under a line of words, without a large figure
  private var leads: Bool {
    switch field {
    case .timeInZones, .altitudeProfile, .lapBars, .lapHeartRateBars, .kilometerBars,
      .climbRateBars, .routeProgress, .routeWaypoints, .bestPower, .lapRace, .goalRings,
      .paceHeartRate, .precipitationBars, .weatherProfile:
      return true
    default: return style?.isGraph == true || size.height < 64
    }
  }

  @ViewBuilder private var large: some View {
    switch field {
    case .heartRateZoneArc where size.height >= 64, .powerZoneArc where size.height >= 64: arc
    case .timeInZones where size.height >= 110: zoneRows
    case .windCompass where size.height >= 100: picture(compact: false).padding(4)
    case .goalRings where size.height >= 88: picture(compact: false).padding(4)
    case _ where leads:
      VStack(spacing: size.height < 64 ? 2 : 4) {
        header(leadingName, trailing: leadingNote)
        picture(compact: size.height < 50)
      }
      .padding(.horizontal, 4)
      .padding(.vertical, size.height < 64 ? 2 : 4)
    default:
      let font = labelFont
      let chart = size.height * 0.36
      let rest = size.height - chart - font * 1.2 - 14
      VStack(spacing: 2) {
        header(name, trailing: note)
        Text(value.text)
          .font(.system(size: figureSize(height: rest), weight: .semibold, design: .rounded))
          .monospacedDigit()
          .foregroundStyle(value.status == nil ? tint : statusColor(value.status))
          .lineLimit(1)
          .minimumScaleFactor(0.5)
          .padding(.vertical, -figureSize(height: rest) * 0.13)
          .frame(height: max(0, rest))
        picture(compact: false).frame(height: chart)
      }
      .padding(4)
    }
  }

  private var labelFont: CGFloat { min(15, max(11, size.height * 0.12)) }

  private func figureSize(height: CGFloat) -> CGFloat {
    let width = FieldCell.valueSize(value.text, in: CGSize(width: size.width - 8, height: 1000))
    return max(14, min(height / 0.94, width))
  }

  /// "PULS Z3" says enough: the unit would not fit beside it
  private var hasZoneName: Bool { field == .heartRateZoneArc || field == .powerZoneArc }

  /// The same for "KM/H", which on a bike stands in place of "PACE"
  private var nameSaysUnit: Bool {
    let isPace = field == .paceTrend || field == .paceAgainstAverage || field == .paceTarget
    return hasZoneName || (isPace && !snapshot.showsPace)
  }

  private var name: String {
    if field.valueField(style, showsPace: snapshot.showsPace) != field { return label }
    switch field {
    case .paceTrend, .paceAgainstAverage: return snapshot.showsPace ? label : "KM/H"
    case .paceTarget: return value.label == nil && !snapshot.showsPace ? "KM/H" : label
    case .heartRateZoneArc:
      return snapshot.heartRateZone.map { "\(label) Z\($0)" } ?? label
    case .powerZoneArc:
      return snapshot.powerZone.map { "\(label) Z\($0)" } ?? label
    default: return label
    }
  }

  private var minutes: Int { style?.minutes ?? (field == .paceHeartRate ? 0 : 5) }
  private var minutesText: String { minutes == 0 ? "gesamt" : "\(minutes) min" }

  /// With the value, where no large figure shows it
  private var leadingName: String {
    switch field {
    case .timeInZones, .altitudeProfile, .lapBars, .kilometerBars, .bestPower, .goalRings,
      .paceHeartRate, .lapHeartRateBars, .routeWaypoints:
      return name
    case .precipitationBars: return "NIEDERSCHLAG"
    case .weatherProfile: return snapshot.weather?.hardestStop?.words ?? "WETTER IM PROFIL"
    case .lapRace:
      return snapshot.lapNumber > 1 ? "GEGEN RUNDE \(snapshot.lapNumber - 1)" : name
    case .routeProgress:
      guard let route = snapshot.route, let whole = route.overview?.ascent else { return name }
      return "\(Format.integer(max(0, whole - route.end.ascent))) m"
    case .heartRateZoneArc, .powerZoneArc: return name
    default: return "\(name) \(value.text)"
    }
  }

  private var leadingNote: String {
    switch field {
    case .timeInZones, .altitudeProfile, .lapBars, .lapHeartRateBars, .lapRace, .paceHeartRate,
      .heartRateZoneArc, .goalRings:
      return "\(value.text) \(value.unit)"
    case .powerZoneArc: return "\(value.text) W"
    case .kilometerBars:
      guard let last = snapshot.history?.kilometers.last, let average = snapshot.averageSpeed,
        average > 0.3
      else { return "" }
      let gap = 1000 / average - last
      let whole = Int(abs(gap).rounded())
      return whole == 0 ? "wie Ø" : "\(whole) s \(gap > 0 ? "schneller" : "langsamer")"
    case .precipitationBars: return precipitationNote
    case .weatherProfile: return ""
    case .climbRateBars: return "Ø \(Format.integer(snapshot.averageAscentSpeed)) m/h"
    case .routeProgress:
      return snapshot.route?.overview.map { "von \(Format.integer($0.ascent)) m" } ?? "keine Route"
    case .routeWaypoints:
      guard let route = snapshot.route, let overview = route.overview else { return "keine Route" }
      let done = Format.decimal((route.progress ?? 0) / 1000, digits: 1)
      return "\(done) von \(Format.decimal(overview.total / 1000, digits: 1)) km"
    case .bestPower:
      return snapshot.powerRecords?.contains { $0 != nil } == true ? "zur Bestmarke" : "W"
    default: return note
    }
  }

  private var precipitationNote: String {
    guard let weather = snapshot.weather, weather.now != nil else { return "kein Wetter" }
    guard let falling = weather.falling else { return "trocken" }
    if falling.isNow { return falling.until.map { "bis \(Format.clock($0))" } ?? "hält an" }
    return "ab \(Format.clock(falling.from))"
  }

  /// The band to stay within: the step's, else the athlete's own
  private var target: (band: TargetBand, value: Double?, kind: StepTarget.Kind)? {
    let isPace = field == .paceTarget
    if let step = interval?.target, interval?.finished != true {
      let fits = isPace ? step.kind == .pace || step.kind == .speed : step.kind == .cadence
      if fits { return (TargetBand(low: step.low, high: step.high), interval?.value, step.kind) }
    }
    let own = isPace ? snapshot.paceBand : snapshot.cadenceBand
    let kind: StepTarget.Kind = isPace ? (snapshot.showsPace ? .pace : .speed) : .cadence
    return own.map { ($0, isPace ? snapshot.speed : snapshot.cadence, kind) }
  }

  private var targetNote: String {
    guard let target else { return "kein Ziel" }
    guard let value = target.value else { return "" }
    return StepTarget(kind: target.kind, low: target.band.low, high: target.band.high)
      .advice(target.band.status(value))
  }

  private func header(_ words: String, trailing: String) -> some View {
    HStack(alignment: .firstTextBaseline, spacing: 3) {
      Text(words).foregroundStyle(.white.opacity(0.8))
      Spacer(minLength: 4)
      Text(trailing).monospacedDigit()
    }
    .font(.system(size: labelFont, weight: .semibold))
    .lineLimit(1)
    .minimumScaleFactor(0.7)
  }

  /// What the picture compares with, in words
  private var note: String {
    switch field {
    case .paceAgainstAverage: return deviation?.words ?? ""
    case .heartRateTrend, .paceTrend, .gradedPaceTrend, .powerTrend: return minutesText
    case .paceTarget, .cadenceTarget: return targetNote
    case .windCompass: return snapshot.weather?.windFrom ?? value.unit
    case .lapProgress:
      if let interval, !interval.finished { return "Rest" }
      guard let goal = snapshot.lapGoal else { return value.unit }
      return value.unit == "m"
        ? "m von \(Format.integer(goal))" : "km von \(Format.decimal(goal / 1000, digits: 2))"
    case .cadenceBand:
      return snapshot.averageCadence.map { "Ø \(Format.integer($0))" } ?? value.unit
    default: return value.unit
    }
  }

  // MARK: - Pictures

  private var arc: some View {
    let scale = field == .powerZoneArc ? snapshot.powerScale : snapshot.heartRateScale
    let current = field == .powerZoneArc ? snapshot.power3s : snapshot.heartRate
    let radius = max(20, min(size.width / 2 - 8, size.height - 16))
    let figure = FieldCell.valueSize(
      value.text, in: CGSize(width: radius * 1.45, height: radius))
    return ZStack(alignment: .bottom) {
      Canvas { context, area in
        let center = CGPoint(x: area.width / 2, y: area.height - 4)
        let zones = scale?.count ?? 1
        let active = current.flatMap { value in scale?.index(value) }
        for zone in 0..<zones {
          let step = 180 / Double(zones)
          var path = Path()
          path.addArc(
            center: center, radius: radius,
            startAngle: .degrees(180 + Double(zone) * step + 1.5),
            endAngle: .degrees(180 + Double(zone + 1) * step - 1.5), clockwise: false)
          context.stroke(
            path, with: .color(scale == nil ? track : zoneColor(zone).opacity(zone == active ? 1 : 0.5)),
            lineWidth: zone == active ? 12 : 7)
        }
        if let current, let scale {
          let angle = Double.pi * (1 + scale.position(current))
          dot(
            context,
            at: CGPoint(x: center.x + radius * cos(angle), y: center.y + radius * sin(angle)))
        }
      }
      VStack(spacing: 0) {
        Text(value.text)
          .font(.system(size: figure, weight: .semibold, design: .rounded))
          .monospacedDigit()
          .foregroundStyle(tint)
          .lineLimit(1)
          .padding(.vertical, -figure * 0.13)
        Text(name)
          .font(.system(size: max(11, radius * 0.2), weight: .semibold))
          .foregroundStyle(.white.opacity(0.8))
      }
    }
  }

  private var zoneRows: some View {
    let seconds = snapshot.zoneSeconds
    let longest = max(1, seconds.max() ?? 1)
    let active = (snapshot.heartRateZone ?? 0) - 1
    let row = (size.height - labelFont * 1.2 - 12) / CGFloat(max(1, seconds.count))
    let font = min(20, max(10, row * 0.6))
    return VStack(spacing: 0) {
      header(name, trailing: "PULS \(Format.integer(snapshot.heartRate))")
      if seconds.isEmpty {
        Text("Keine Zonen oder kein Puls").font(.footnote).foregroundStyle(.secondary)
          .frame(maxHeight: .infinity)
      }
      ForEach(Array(seconds.indices.reversed()), id: \.self) { zone in
        HStack(spacing: 6) {
          Text("Z\(zone + 1)")
            .foregroundStyle(.white.opacity(zone == active ? 1 : 0.8))
            .frame(width: font * 1.5, alignment: .leading)
          GeometryReader { area in
            UnevenRoundedRectangle(bottomTrailingRadius: 3, topTrailingRadius: 3)
              .fill(zoneColor(zone))
              .frame(
                width: max(3, area.size.width * seconds[zone] / longest),
                height: row * (zone == active ? 0.62 : 0.42))
              .frame(maxHeight: .infinity)
          }
          Text(Format.duration(seconds[zone]))
            .monospacedDigit()
            .frame(width: font * 3.2, alignment: .trailing)
        }
        .font(.system(size: font, weight: .semibold, design: .rounded))
        .lineLimit(1)
        .minimumScaleFactor(0.6)
        .frame(height: row)
      }
    }
    .padding(.horizontal, 8)
    .padding(.vertical, 4)
  }

  private func picture(compact: Bool) -> some View {
    Canvas { context, area in
      let painter = GraphicPainter(snapshot: snapshot, interval: interval, compact: compact)
      switch field {
      case .heartRateZoneArc: zoneStrip(context, area, snapshot.heartRateScale, snapshot.heartRate)
      case .powerZoneArc: zoneStrip(context, area, snapshot.powerScale, snapshot.power3s)
      case .heartRateTrend:
        trend(context, area, \.heartRate, span: 20, scale: snapshot.heartRateScale, compact)
      case .powerTrend: trend(context, area, \.power, span: 60, scale: snapshot.powerScale, compact)
      case .paceTrend: trend(context, area, \.speed, span: 0.5, scale: nil, compact)
      case .gradedPaceTrend:
        trend(context, area, \.gradeAdjustedSpeed, span: 0.5, scale: nil, compact)
      case .paceAgainstAverage: centred(context, area, deviation?.share)
      case .cadenceBand:
        // 10 steps a minute off the average reach the end of the scale
        centred(
          context, area,
          snapshot.cadence.flatMap { now in snapshot.averageCadence.map { (now - $0) / 10 } })
      case .timeInZones: shares(context, area)
      case .altitudeProfile: terrain(context, area)
      case .lapBars: laps(context, area, compact)
      case .lapProgress: progress(context, area)
      case .gradeSlope: slope(context, area)
      case .lapHeartRateBars: painter.lapHeartRates(context, area)
      case .paceTarget, .cadenceTarget:
        let kind = target?.kind ?? .pace
        painter.band(context, area, target?.band, value: target?.value) {
          kind == .pace ? Format.pace($0) : kind == .speed ? Format.speed($0) : Format.integer($0)
        }
      case .kilometerBars: painter.kilometers(context, area)
      case .climbRateBars: painter.climbRates(context, area)
      case .routeProgress: painter.routeProgress(context, area)
      case .routeWaypoints: painter.waypoints(context, area)
      case .bestPower: painter.bestPower(context, area)
      case .lapRace: painter.lapRace(context, area)
      case .goalRings: painter.goals(context, area)
      case .paceHeartRate: painter.paceAndHeartRate(context, area, minutes: minutes)
      case .precipitationBars: painter.precipitation(context, area)
      case .weatherProfile: painter.weatherProfile(context, area)
      case .windCompass: painter.wind(context, area)
      default: break
      }
    }
  }

  private func dot(_ context: GraphicsContext, at point: CGPoint, radius: CGFloat = 6) {
    func circle(_ r: CGFloat) -> Path {
      Path(ellipseIn: CGRect(x: point.x - r, y: point.y - r, width: 2 * r, height: 2 * r))
    }
    context.fill(circle(radius + 2), with: .color(.black))
    context.fill(circle(radius), with: .color(.white))
  }

  private func zoneStrip(
    _ context: GraphicsContext, _ area: CGSize, _ scale: ZoneScale?, _ value: Double?
  ) {
    let zones = scale?.count ?? 5
    let active = value.flatMap { value in scale?.index(value) }
    let width = (area.width - CGFloat(zones - 1) * 2) / CGFloat(zones)
    for zone in 0..<zones {
      let full = min(12, area.height)
      let height = zone == active ? full : full * 0.55
      let rect = CGRect(
        x: CGFloat(zone) * (width + 2), y: (area.height - height) / 2, width: width, height: height)
      context.fill(
        Path(roundedRect: rect, cornerRadius: 2),
        with: .color(scale == nil ? track : zoneColor(zone).opacity(zone == active ? 1 : 0.5)))
    }
  }

  private func trend(
    _ context: GraphicsContext, _ area: CGSize, _ path: KeyPath<TrendPoint, Double?>,
    span: Double, scale: ZoneScale?, _ compact: Bool
  ) {
    let (series, capacity) = snapshot.series(minutes: minutes)
    let points = series.enumerated().compactMap { index, point in
      point[keyPath: path].map { (index: index, value: $0) }
    }
    guard let low = points.map(\.value).min(), let high = points.map(\.value).max() else { return }
    // A calm value must not look wild: the scale covers at least `span`
    let pad = max(0, span - (high - low)) / 2 + (high - low) * 0.1
    let bottom = low - pad
    let range = max(high + pad - bottom, 0.001)
    let end: CGFloat = compact ? 3 : 8
    func y(_ value: Double) -> CGFloat { area.height * (1 - (value - bottom) / range) }
    // The newest point stands at the right edge from the start
    let shift = capacity - series.count
    func x(_ index: Int) -> CGFloat {
      (area.width - end) * CGFloat(index + shift) / CGFloat(capacity - 1)
    }
    // The pulse in its zones' colours unless told otherwise
    let byZone = scale != nil && (style?.colour == "zone" || (style?.colour == nil && field == .heartRateTrend))

    if let scale, byZone {
      zonedLine(
        context, area, points.map { CGPoint(x: x($0.index), y: y($0.value)) },
        points.map { scale.index($0.value) }, compact)
    }
    if style?.line == "target", let band = targetOfTrend, !compact {
      let top = max(0, y(band.high))
      let height = min(area.height, y(band.low)) - top
      if height > 0 {
        context.fill(
          Path(CGRect(x: 0, y: top, width: area.width, height: height)),
          with: .color(GraphicPainter.target.opacity(0.55)))
      }
    }
    if style?.line == "average", let average = averageOfTrend, !compact {
      let height = y(average)
      if height > 0, height < area.height {
        var dashes = Path()
        dashes.move(to: CGPoint(x: 0, y: height))
        dashes.addLine(to: CGPoint(x: area.width, y: height))
        context.stroke(
          dashes, with: .color(.white.opacity(0.9)), style: StrokeStyle(lineWidth: 1.5, dash: [4, 3]))
      }
    }
    if let scale, !compact, !byZone {
      for zone in 0..<scale.count {
        let from = zone == 0 ? bottom : max(bottom, scale.limits[zone - 1])
        let to = zone == scale.count - 1 ? bottom + range : min(bottom + range, scale.limits[zone])
        guard to > from else { continue }
        context.fill(
          Path(CGRect(x: 0, y: y(to) + 0.5, width: area.width, height: max(0, y(from) - y(to) - 1))),
          with: .color(zoneColor(zone).opacity(0.35)))
      }
    }
    var line = Path()
    for (position, point) in points.enumerated() {
      let place = CGPoint(x: x(point.index), y: y(point.value))
      if position == 0 { line.move(to: place) } else { line.addLine(to: place) }
    }
    if !byZone {
      context.stroke(
        line, with: .color(style?.colour == "quantity" ? field.tint : .white),
        style: StrokeStyle(lineWidth: compact ? 1.5 : 2.5, lineCap: .round, lineJoin: .round))
    }
    if let last = points.last {
      dot(context, at: CGPoint(x: x(last.index), y: y(last.value)), radius: compact ? 2 : 4.5)
    }
  }

  /// A line in the colours of the zones it passes, over their shades
  private func zonedLine(
    _ context: GraphicsContext, _ area: CGSize, _ places: [CGPoint], _ zones: [Int], _ compact: Bool
  ) {
    var start = 0
    while start < places.count - 1 {
      var end = start + 1
      while end < places.count - 1, zones[end] == zones[start] { end += 1 }
      let part = Array(places[start...end])
      var line = Path()
      line.addLines(part)
      if !compact {
        var shade = line
        shade.addLine(to: CGPoint(x: part[part.count - 1].x, y: area.height))
        shade.addLine(to: CGPoint(x: part[0].x, y: area.height))
        shade.closeSubpath()
        context.fill(shade, with: .color(zoneColor(zones[start]).opacity(0.35)))
      }
      context.stroke(
        line, with: .color(zoneColor(zones[start])),
        style: StrokeStyle(lineWidth: compact ? 2 : 3.5, lineCap: .round, lineJoin: .round))
      start = end
    }
  }

  private var averageOfTrend: Double? {
    switch field {
    case .heartRateTrend: return snapshot.averageHeartRate
    case .powerTrend: return snapshot.averagePower
    case .paceTrend: return snapshot.averageSpeed
    case .gradedPaceTrend: return snapshot.normalizedGradedSpeed
    default: return nil
    }
  }

  /// The step's target where it is for this quantity, else the alarms' range
  private var targetOfTrend: TargetBand? {
    if let step = interval?.target, interval?.finished != true {
      let kinds: [StepTarget.Kind]
      switch field {
      case .heartRateTrend: kinds = [.heartRate]
      case .powerTrend: kinds = [.power]
      case .paceTrend: kinds = [.speed]
      default: kinds = [.pace]
      }
      if kinds.contains(step.kind) { return TargetBand(low: step.low, high: step.high) }
    }
    switch field {
    case .heartRateTrend: return snapshot.heartRateBand
    case .paceTrend, .gradedPaceTrend: return snapshot.paceBand
    default: return nil
    }
  }

  /// The pace now against the average: seconds a kilometer, or km/h
  private var deviation: (share: Double, words: String)? {
    guard let now = snapshot.speed, let average = snapshot.averageSpeed, now > 0.3, average > 0.3
    else { return nil }
    if snapshot.showsPace {
      let seconds = 1000 / average - 1000 / now
      let whole = Int(abs(seconds).rounded())
      return (
        seconds / 45, whole == 0 ? "wie Ø" : "\(whole) s \(seconds > 0 ? "schneller" : "langsamer")"
      )
    }
    let kmh = (now - average) * 3.6
    return (kmh / 8, "\(kmh < 0 ? "−" : "+")\(Format.decimal(abs(kmh), digits: 1)) zu Ø")
  }

  /// A bar from the middle: right is more than the average, left is less
  private func centred(_ context: GraphicsContext, _ area: CGSize, _ share: Double?) {
    let height = min(14, area.height * 0.6)
    let top = (area.height - height) / 2
    context.fill(
      Path(roundedRect: CGRect(x: 0, y: top, width: area.width, height: height), cornerRadius: 3),
      with: .color(track))
    let middle = area.width / 2
    if let share {
      let length = middle * max(-1, min(1, share))
      context.fill(
        Path(
          roundedRect: CGRect(
            x: min(middle, middle + length), y: top, width: abs(length), height: height),
          cornerRadius: 2), with: .color(accent))
    }
    let tall = min(area.height, height + 10)
    context.fill(
      Path(
        roundedRect: CGRect(
          x: middle - 1.5, y: (area.height - tall) / 2, width: 3, height: tall), cornerRadius: 1.5),
      with: .color(.white))
  }

  private func shares(_ context: GraphicsContext, _ area: CGSize) {
    let total = snapshot.zoneSeconds.reduce(0, +)
    guard total > 0 else { return }
    let height = min(12, area.height)
    var x: CGFloat = 0
    for (zone, seconds) in snapshot.zoneSeconds.enumerated() where seconds > 0 {
      let width = area.width * seconds / total
      context.fill(
        Path(CGRect(x: x, y: (area.height - height) / 2, width: max(1, width - 1), height: height)),
        with: .color(zoneColor(zone)))
      x += width
    }
  }

  private func terrain(_ context: GraphicsContext, _ area: CGSize) {
    let heights = snapshot.terrain
    guard heights.count > 1, let low = heights.min(), let high = heights.max() else { return }
    // Flat ground stays flat: at least 30 m from bottom to top
    let range = max(30, high - low) * 1.15
    let large = area.height > 24
    let end: CGFloat = large ? 6 : 3
    let margin: CGFloat = large ? 7 : 3
    // In steps with their types: as one expression, older compilers give up on it
    let step: CGFloat = (area.width - end) / CGFloat(heights.count - 1)
    let bottom: CGFloat = area.height - 1
    let scale: CGFloat = (area.height - margin) / CGFloat(range)
    let base: Double = low - range * 0.05
    let points: [CGPoint] = heights.enumerated().map { index, height -> CGPoint in
      let above = CGFloat(height - base)
      return CGPoint(x: step * CGFloat(index), y: bottom - scale * above)
    }
    var line = Path()
    line.addLines(points)
    var ground = line
    ground.addLine(to: CGPoint(x: points[points.count - 1].x, y: area.height))
    ground.addLine(to: CGPoint(x: 0, y: area.height))
    ground.closeSubpath()
    context.fill(ground, with: .color(accent.opacity(0.35)))
    context.stroke(
      line, with: .color(accent),
      style: StrokeStyle(lineWidth: large ? 2.5 : 1.5, lineCap: .round, lineJoin: .round))
    dot(context, at: points[points.count - 1], radius: large ? 4.5 : 2)
  }

  /// The last laps and the current one: higher is faster
  private func laps(_ context: GraphicsContext, _ area: CGSize, _ compact: Bool) {
    let laps =
      snapshot.pastLaps + [
        PastLap(number: snapshot.lapNumber, averageSpeed: snapshot.lap.averageSpeed)
      ]
    let speeds = laps.compactMap(\.averageSpeed)
    guard let low = speeds.min(), let high = speeds.max() else { return }
    let numbers: CGFloat = compact ? 0 : 15
    let slot = area.width / 6
    for (index, lap) in laps.enumerated() {
      let isCurrent = index == laps.count - 1
      let middle = slot * (CGFloat(index) + 0.5)
      if let speed = lap.averageSpeed {
        // The slowest keeps a third, so that a small gap shows without lying
        // about a bar that would be gone
        let share = high - low > 0.01 ? (speed - low) / (high - low) : 1
        let height = (area.height - numbers) * (0.35 + 0.65 * share)
        context.fill(
          Path(
            roundedRect: CGRect(
              x: middle - slot * 0.4, y: area.height - numbers - height, width: slot * 0.8,
              height: height), cornerRadius: compact ? 1 : 3),
          with: .color(isCurrent ? accent : Color(white: 0.37)))
      }
      if !compact {
        context.draw(
          Text("\(lap.number)").font(.system(size: 12, weight: .semibold))
            .foregroundColor(isCurrent ? .white : Color(white: 0.8)),
          at: CGPoint(x: middle, y: area.height - 6))
      }
    }
  }

  private func progress(_ context: GraphicsContext, _ area: CGSize) {
    let share: Double?
    if let interval, !interval.finished {
      share = interval.progress
    } else {
      share = snapshot.lapGoal.flatMap { $0 > 0 ? snapshot.lap.distance / $0 : nil }
    }
    let height = min(14, area.height)
    let top = (area.height - height) / 2
    let bar = CGRect(x: 0, y: top, width: area.width, height: height)
    context.fill(Path(roundedRect: bar, cornerRadius: height / 2), with: .color(track))
    guard let share else { return }
    let width = max(height, area.width * max(0, min(1, share)))
    context.fill(
      Path(
        roundedRect: CGRect(x: 0, y: top, width: width, height: height), cornerRadius: height / 2),
      with: .color(accent))
  }

  /// The ground as it rises or falls to the right; 12 % fills the height
  private func slope(_ context: GraphicsContext, _ area: CGSize) {
    let grade = snapshot.grade ?? 0
    let rise = area.height * min(1, abs(grade) / 0.12)
    var ground = Path()
    if abs(grade) < 0.005 {
      ground.addRect(CGRect(x: 0, y: area.height - 2, width: area.width, height: 2))
    } else {
      ground.move(to: CGPoint(x: 0, y: area.height))
      ground.addLine(to: CGPoint(x: area.width, y: area.height))
      ground.addLine(to: CGPoint(x: grade > 0 ? area.width : 0, y: area.height - max(3, rise)))
      ground.closeSubpath()
    }
    context.fill(ground, with: .color(grade < 0 ? accent : zoneColor(3)))
  }
}
