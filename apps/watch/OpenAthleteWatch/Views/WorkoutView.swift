import SwiftUI
import WatchKit

/// The recording's pages, side by side: the controls first (left), then the
/// data pages, the planned session, the profile and the climbs of a route,
/// and the map. A swipe turns them, on the
/// map one over its values, as a finger on the map itself moves it. The
/// Digital Crown turns them too, for wet fingers and gloves, except on the
/// map, which it zooms. On a climb with waypoints it zooms in once before it
/// turns on.
struct WorkoutView: View {
  @Environment(WorkoutManager.self) private var workout
  @Environment(\.isLuminanceReduced) private var isDimmed
  @State private var selection = Self.firstPage
  @State private var camera = MapCamera()
  @State private var isMapLarge = false
  @State private var isSettingUpMap = false
  @State private var isReadingBulletin = false
  @State private var isReadingWeather = false
  @State private var isClimbZoomed = Self.startsZoomed
  @State private var isShowingSteps = false

  @FocusState private var hasCrown: Bool
  @State private var crown = 0.0
  @State private var crownTurn = CrownTurn()
  /// The turn that led to the map ends there, instead of zooming it at once
  @State private var crownRests = false

  private static let intervalPage = 100
  private static let mapPage = 200
  private static let profilePage = 300
  private static let climbPage = 301
  private static let weatherPage = 400

  /// The first data page; the UI tests start on the one they look at
  private static var firstPage: Int {
    #if DEBUG
      if WorkoutManager.isDemo {
        let demo = UserDefaults.standard
        return demo.object(forKey: "demoPage") == nil ? 1 : demo.integer(forKey: "demoPage")
      }
    #endif
    return 1
  }

  /// The UI tests look at the zoomed climb too
  private static var startsZoomed: Bool {
    #if DEBUG
      if WorkoutManager.isDemo {
        return ProcessInfo.processInfo.arguments.contains("-demoClimbZoom")
      }
    #endif
    return false
  }

  /// A planned session starts on its steps
  private func showIntervalFirst() {
    #if DEBUG
      if WorkoutManager.isDemo { return }
    #endif
    if workout.hasSession { selection = Self.intervalPage }
  }

  /// The page to follow: the step of a planned session, else the first one
  private var mainPage: Int {
    workout.hasSession && workout.interval?.finished != true ? Self.intervalPage : 1
  }

  /// The pages' tags, from left to right
  private var pages: [Int] {
    var tags = Array(0...workout.settings.pages.count)
    if workout.hasSession { tags.append(Self.intervalPage) }
    if let profile = routeProfile {
      tags.append(Self.profilePage)
      if !profile.heights.climbs.isEmpty { tags.append(Self.climbPage) }
    }
    if workout.settings.showsWeather { tags.append(Self.weatherPage) }
    // The last one: the crown zooms the map, and does not turn on from it
    if workout.settings.showMap { tags.append(Self.mapPage) }
    return tags
  }

  /// The route that is followed, if its pages are wanted
  private var routeProfile: RouteProfile? {
    workout.settings.showsRouteProfile ? workout.routeProfile : nil
  }

  var body: some View {
    let settings = workout.settings
    TabView(selection: $selection) {
      ControlsView(
        selection: $selection, mainPage: mainPage,
        onSetUpMap: settings.showMap ? { isSettingUpMap = true } : nil,
        onReadBulletin: hasBulletins ? { isReadingBulletin = true } : nil,
        onReadWeather: settings.showsWeather ? { isReadingWeather = true } : nil
      )
      .environment(\.isPageShown, shows(0))
      .tag(0)
      ForEach(Array(settings.pages.enumerated()), id: \.element.id) { index, page in
        DataPageView(page: page).environment(\.isPageShown, shows(index + 1)).tag(index + 1)
      }
      if workout.hasSession {
        IntervalPageView { isShowingSteps = true }
          .environment(\.isPageShown, shows(Self.intervalPage))
          .tag(Self.intervalPage)
      }
      if let profile = routeProfile {
        RouteProfilePage(profile: profile)
          .environment(\.isPageShown, shows(Self.profilePage))
          .tag(Self.profilePage)
        if !profile.heights.climbs.isEmpty {
          RouteClimbPage(profile: profile, isZoomed: isClimbZoomed)
            .environment(\.isPageShown, shows(Self.climbPage))
            .tag(Self.climbPage)
        }
      }
      if settings.showsWeather {
        WeatherPage { isReadingWeather = true }
          .environment(\.isPageShown, shows(Self.weatherPage))
          .tag(Self.weatherPage)
      }
      if settings.showMap {
        MapPageView(camera: camera, isCovered: isMapLarge) { isMapLarge = true }
          .environment(\.isPageShown, shows(Self.mapPage))
          .tag(Self.mapPage)
      }
    }
    .onChange(of: isDimmed, initial: true) { workout.dim(isDimmed) }
    .onDisappear { workout.dim(false) }
    // The system's dots would lie on the lowest figures
    .tabViewStyle(.page(indexDisplayMode: .never))
    .overlay {
      PageDots(count: pages.count, current: pages.firstIndex(of: selection) ?? 0)
        .padding(.bottom, 4)
        .frame(maxHeight: .infinity, alignment: .bottom)
        .ignoresSafeArea()
        .allowsHitTesting(false)
    }
    // Over the pages, not among them: no swipe can turn it away
    .overlay {
      if isMapLarge {
        LargeMapView(
          camera: camera, onSetUp: { isSettingUpMap = true },
          onReadBulletin: { isReadingBulletin = true }, onDone: { isMapLarge = false })
      }
    }
    #if DEBUG
      // Tells the UI tests which page is shown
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
          onBack: workout.canStepBack ? { workout.stepBack() } : nil,
          onDismiss: { workout.dismissStepSummary() })
      } else if let seconds = workout.countdown {
        CountdownOverlay(seconds: seconds)
      } else if let notice = workout.routeNotice {
        RouteNoticeOverlay(notice: notice, onDismiss: { workout.dismissRouteNotice() })
      }
    }
    .overlay(alignment: .top) {
      if let notice = workout.sensorNotice {
        SensorNoticeBanner(notice: notice) { workout.dismissSensorNotice() }
      }
    }
    .sheet(isPresented: $isShowingSteps, onDismiss: { hasCrown = true }) { StepListView() }
    // Not from the large map itself: only here the crown comes back to it
    .sheet(
      isPresented: $isSettingUpMap,
      onDismiss: {
        hasCrown = true
        camera.fit()
      }
    ) {
      MapSetupView(
        setup: workout.settings.mapSetup, change: workout.setUpMap,
        turns: Binding(
          get: { workout.settings.turnsMap },
          set: { turns in
            camera.follow()
            workout.turnMap(turns)
          }),
        hasBulletins: hasBulletins)
    }
    .sheet(isPresented: $isReadingBulletin, onDismiss: { hasCrown = true }) {
      NavigationStack { AvalancheListView() }
    }
    .sheet(isPresented: $isReadingWeather, onDismiss: { hasCrown = true }) { WeatherSheet() }
    .onAppear { showIntervalFirst() }
    // One listener for all pages, so that none of them can keep the crown
    .focusable()
    .focused($hasCrown)
    .digitalCrownRotation(
      detent: $crown, from: -crownRange, through: crownRange, by: crownStride, sensitivity: .low,
      isContinuous: false, isHapticFeedbackEnabled: true, onIdle: { crownRests = false }
    )
    .digitalCrownAccessory(.hidden)
    .onChange(of: crown) { _, value in turnCrown(to: value) }
    .onChange(of: selection) {
      hasCrown = true
      // The next look at the map starts where the athlete is
      camera.follow()
    }
    .onAppear { hasCrown = true }
  }

  /// Only the page in front follows the values each second, see
  /// `WorkoutManager.pageValues`
  private func shows(_ page: Int) -> Bool {
    selection == page && !isMapLarge && !isSettingUpMap && !isReadingBulletin
      && !isReadingWeather
  }

  /// Any bulletin on the watch can be read, whatever its age: its page says it
  private var hasBulletins: Bool { AvalancheStore.shared.report?.regions.isEmpty == false }

  private var crownZooms: Bool { isMapLarge || selection == Self.mapPage }
  private var crownStep: Double { crownZooms ? MapCamera.crownStep : 1 }

  private var crownRange: Double { UserDefaults.standard.double(forKey: "xRange") }
  private var crownStride: Double {
    UserDefaults.standard.bool(forKey: "xFixed") ? MapCamera.crownStep : crownStep
  }

  private func turnCrown(to value: Double) {
    let steps = crownTurn.steps(to: value, of: crownStep)
    guard steps != 0 else { return }
    if crownZooms {
      if !crownRests { camera.zoom(in: steps) }
    } else if let shown = pages.firstIndex(of: selection) {
      // The stretch of a climb to its next waypoint lies behind the whole
      // climb, as a page of its own would: a turn zooms in before it turns on
      let zooms = workout.pageValues(shown: false).snapshot.route?.climb?.section != nil
      let forward = steps > 0
      var index = shown
      var zoomed = isClimbZoomed
      for _ in 0..<abs(steps) {
        if pages[index] == Self.climbPage, zooms, zoomed != forward {
          zoomed = forward
          continue
        }
        let next = min(pages.count - 1, max(0, index + (forward ? 1 : -1)))
        if next != index, pages[next] == Self.climbPage { zoomed = !forward }
        index = next
      }
      if pages[index] == Self.mapPage { crownRests = true }
      withAnimation {
        selection = pages[index]
        isClimbZoomed = zoomed
      }
    }
  }
}

/// Which of the pages is shown, in the display's lowest margin
private struct PageDots: View {
  static let height: CGFloat = 5
  let count: Int
  let current: Int

  var body: some View {
    HStack(spacing: 4) {
      ForEach(0..<count, id: \.self) { index in
        Circle()
          .fill(.white.opacity(index == current ? 1 : 0.4))
          .frame(width: Self.height, height: Self.height)
      }
    }
    .accessibilityElement()
    .accessibilityLabel("Seite \(current + 1) von \(count)")
  }
}

/// Whether a page of the recording is the one in front
private struct PageShownKey: EnvironmentKey {
  static let defaultValue = true
}

extension EnvironmentValues {
  var isPageShown: Bool {
    get { self[PageShownKey.self] }
    set { self[PageShownKey.self] = newValue }
  }
}

/// One data page of the recording
struct DataPageView: View {
  /// Room for the display's round corners
  static let cornerInset: CGFloat = 14
  /// What the page has on this display, under the clock: for the editor,
  /// which must show the fields in the form they will have
  static var size: CGSize {
    let screen = WKInterfaceDevice.current().screenBounds.size
    return CGSize(width: screen.width - 4, height: screen.height - 61.5)
  }

  let page: DataPage
  @Environment(WorkoutManager.self) private var workout
  @Environment(\.isPageShown) private var isShown

  var body: some View {
    let values = workout.pageValues(shown: isShown)
    GeometryReader { geometry in
      DataPageGrid(
        page: page, snapshot: values.snapshot, interval: values.interval,
        ngpMinutes: workout.settings.ngpMinutes,
        coloured: workout.settings.colouredValues ?? false, cornerInset: Self.cornerInset
      )
      // Beside the clock, where the system leaves the room free: all of the
      // page's height goes to the figures
      .overlay(alignment: .topLeading) {
        StatusLine().offset(x: 28, y: -(geometry.safeAreaInsets.top * 0.5 + 7))
      }
    }
    // Above the page dots
    .padding(.bottom, 8)
    .ignoresSafeArea(edges: .bottom)
    // Variant C: on every page of a planned session, the frame says whether
    // the athlete is on target, without turning to the interval page
    .overlay {
      if let interval = values.interval, !interval.finished, interval.target != nil,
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
  var coloured = false
  /// Room the display's round corners take from the outer sides of a last
  /// row of two; a single last field sits between them
  var cornerInset: CGFloat = 0
  var onLongPress: ((Int) -> Void)? = nil

  var body: some View {
    let fields = page.fields
    GeometryReader { geometry in
      let rows = Self.rows(page)
      let weights = Self.weights(page)
      let unit = geometry.size.height / weights.reduce(0, +)
      VStack(spacing: 0) {
        ForEach(Array(rows.enumerated()), id: \.offset) { rowIndex, columns in
          let isLast = rowIndex == rows.count - 1
          let height = unit * weights[rowIndex]
          let (inset, bottom) = Self.margins(
            columns, fields: fields, isLast: isLast, cornerInset: cornerInset)
          let cellSize = CGSize(
            width: (geometry.size.width - 2 * inset) / CGFloat(columns.count),
            height: height - bottom)
          HStack(spacing: 0) {
            ForEach(columns, id: \.self) { slot in
              if slot < fields.count {
                cell(
                  slot: slot, field: fields[slot],
                  size: cellSize,
                  // A single field at the bottom keeps clear of the corners
                  figure: figure(
                    columns, in: cellSize, margin: isLast && columns.count == 1 ? cornerInset : 0))
              }
            }
          }
          .padding(.horizontal, inset)
          .padding(.bottom, bottom)
          .frame(height: height)
          .overlay(alignment: .bottom) {
            if !isLast {
              Rectangle().fill(.white.opacity(0.15)).frame(height: 0.5)
            }
          }
        }
      }
    }
  }

  @ViewBuilder
  private func cell(slot: Int, field: DataField, size: CGSize, figure: CGFloat) -> some View {
    let style = page.style(slot)
    let shown = field.valueField(style, showsPace: snapshot.showsPace)
    let value = shown.value(snapshot, interval: interval)
    let label = value.label ?? shown.label(ngpMinutes: ngpMinutes)
    let tint = tint(field, style: style)
    let content = Group {
      if field.isGraphic {
        GraphicCell(
          field: field, label: label, value: value, snapshot: snapshot, interval: interval,
          size: size, tint: tint, style: style)
      } else {
        FieldCell(field: field, label: label, value: value, size: size, tint: tint, rowFigure: figure)
      }
    }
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

  /// What a row keeps free at its sides and below it
  private static func margins(
    _ columns: [Int], fields: [DataField], isLast: Bool, cornerInset: CGFloat
  ) -> (side: CGFloat, bottom: CGFloat) {
    let isGraphic = columns.contains { $0 < fields.count && fields[$0].isGraphic }
    let side: CGFloat = isLast && (columns.count > 1 || isGraphic) ? cornerInset : 0
    return (side, isGraphic && columns.count == 1 ? side : side / 3)
  }

  /// How large a slot's cell is on a page of that size
  static func cellSize(
    slot: Int, page: DataPage, in size: CGSize, cornerInset: CGFloat
  ) -> CGSize {
    let rows = rows(page)
    let weights = weights(page)
    guard let index = rows.firstIndex(where: { $0.contains(slot) }) else { return size }
    let columns = rows[index]
    let (side, bottom) = margins(
      columns, fields: page.fields, isLast: index == rows.count - 1, cornerInset: cornerInset)
    let height: CGFloat = size.height * weights[index] / weights.reduce(0, +)
    let width: CGFloat = (size.width - 2 * side) / CGFloat(columns.count)
    return CGSize(width: width, height: height - bottom)
  }

  /// The field's own choice before the sport's
  private func tint(_ field: DataField, style: FieldStyle?) -> Color {
    // An old forecast must not look like today's
    if field.categories.contains(.weather), snapshot.weather?.age == .old { return .gray }
    switch style?.colour {
    case "white": return .primary
    case "quantity": return field.tint
    case "zone":
      let isPower = field.categories.contains(.power)
      let zone = isPower ? snapshot.powerZone : snapshot.heartRateZone
      return zone.map { zoneInk($0 - 1) } ?? field.tint
    default: return coloured ? field.tint : .primary
    }
  }

  /// The font size of a row's largest figure: the labels of the row then
  /// stand at one height, whatever the length of the figures
  private func figure(_ columns: [Int], in size: CGSize, margin: CGFloat) -> CGFloat {
    let room = CGSize(width: size.width - 2 * margin, height: size.height)
    return columns.filter { $0 < page.fields.count && !page.fields[$0].isGraphic }
      .map { FieldCell.valueSize(page.fields[$0].value(snapshot, interval: interval).text, in: room) }
      .max() ?? 0
  }

  /// Three fields stand one above the other; under a graphic as the last,
  /// the two others share a row, so that it gets the height
  static func rows(_ page: DataPage) -> [[Int]] {
    if let own = page.rows {
      var next = 0
      return own.map { row in
        defer { next += row.count }
        return Array(next..<next + row.count)
      }
    }
    if page.layout == .three, page.fields.last?.isGraphic == true { return [[0, 1], [2]] }
    return rows(page.layout)
  }

  /// The slots of each row, in reading order
  static func rows(_ layout: PageLayout) -> [[Int]] {
    switch layout {
    case .one: return [[0]]
    case .two: return [[0], [1]]
    case .three: return [[0], [1], [2]]
    case .four: return [[0, 1], [2, 3]]
    case .five: return [[0, 1], [2, 3], [4]]
    case .six: return [[0, 1], [2, 3], [4, 5]]
    case .seven: return [[0, 1], [2, 3], [4, 5], [6]]
    case .eight: return [[0, 1], [2, 3], [4, 5], [6, 7]]
    }
  }

  /// The single field under rows of two (5 and 7 fields) is the page's
  /// large one: it has the width for it, and gets the height
  static func weights(_ page: DataPage) -> [CGFloat] {
    if let own = page.rows { return own.map { CGFloat($0.height.weight) } }
    let rows = rows(page)
    let fields = page.fields
    return rows.map {
      if $0.count == 1, $0[0] < fields.count, fields[$0[0]].isGraphic {
        return rows.count == 2 ? 2 : 1.8
      }
      return $0.count == 1 && (rows.first?.count ?? 1) > 1 ? 1.3 : 1
    }
  }
}

/// The time of day, the recording's state and the lap
struct StatusLine: View {
  @Environment(WorkoutManager.self) private var workout
  @Environment(\.isPageShown) private var isShown

  var body: some View {
    let values = workout.pageValues(shown: isShown)
    HStack(spacing: 5) {
      Image(systemName: workout.state == .paused ? "pause.fill" : "record.circle")
        .foregroundStyle(workout.state == .paused ? .yellow : .red)
      if workout.state == .paused { Text("Pause").foregroundStyle(.yellow) }
      if !values.gpsReady {
        Image(systemName: "location.slash").foregroundStyle(.orange)
      }
      Text("R\(values.snapshot.lapNumber)").foregroundStyle(.secondary)
    }
    .font(.system(size: 11, weight: .semibold))
    .fixedSize()
    .frame(height: 14)
  }
}

/// One figure, as large as its cell allows. The unit stands beside the label,
/// so the value has the whole width.
struct FieldCell: View {
  let field: DataField
  let label: String
  let value: FieldValue
  let size: CGSize
  var tint: Color = .primary
  /// The font size of the row's largest figure
  var rowFigure: CGFloat?

  var body: some View {
    let labelSize = Self.labelSize(size)
    let valueSize = min(Self.valueSize(value.text, in: size), rowFigure ?? .infinity)
    VStack(spacing: 0) {
      // One text, so that a long name and its unit shrink together
      (Text(label).fontWeight(.semibold).foregroundColor(.white.opacity(0.8))
        + Text(value.unit.isEmpty || field.labelNamesUnit ? "" : " \(value.unit)")
        .foregroundColor(.white.opacity(0.6)))
      .font(.system(size: labelSize))
      .lineLimit(1)
      .minimumScaleFactor(0.6)
      // Three values in a row under the map leave no room to spare
      .padding(.horizontal, size.width < 75 ? 0 : 5)
      Text(value.text)
        .font(.system(size: valueSize, weight: .semibold, design: .rounded))
        .monospacedDigit()
        .foregroundStyle(value.status == nil ? tint : statusColor(value.status))
        .lineLimit(1)
        .minimumScaleFactor(0.5)
        // Digits have no descenders: the line's empty rim goes to the figure
        .padding(.vertical, -valueSize * Self.rim)
        .frame(height: max(rowFigure ?? 0, valueSize) * (1.2 - 2 * Self.rim))
    }
    .padding(.horizontal, Self.margin)
  }

  private static let margin: CGFloat = 3
  /// The part of the font size above and below the digits given back
  private static let rim: CGFloat = 0.13

  static func labelSize(_ cell: CGSize) -> CGFloat {
    min(16, max(11, cell.height * 0.2))
  }

  /// The largest font whose figure fits the cell, by height and by width
  static func valueSize(_ text: String, in cell: CGSize) -> CGFloat {
    let height = (cell.height - labelSize(cell) * 1.2 - 3) / (1.2 - 2 * rim)
    // Widths in parts of the font size, a little over the font's own
    let width = text.reduce(CGFloat(0)) { $0 + (":.,".contains($1) ? 0.3 : 0.64) }
    return max(12, min(height, (cell.width - 2 * margin) / max(width, 1.2)))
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
  case "WARMUP", "COOLDOWN": return Color(red: 0.35, green: 0.66, blue: 1)
  case "REST", "RECOVERY": return Color(red: 0.72, green: 0.75, blue: 0.8)
  default: return .orange
  }
}

/// The step just finished (variant D), over any page for 5 s; a tap closes
struct StepSummaryOverlay: View {
  let result: StepResult
  let next: RunStep?
  /// Takes the change of steps back
  let onBack: (() -> Void)?
  let onDismiss: () -> Void

  var body: some View {
    VStack(alignment: .leading, spacing: 3) {
      Text("\(result.step.numberedTitle) fertig")
        .font(.footnote.weight(.semibold))
        .foregroundStyle(intensityColor(result.step.intensity))
      if let target = result.step.target {
        HStack(alignment: .firstTextBaseline, spacing: 3) {
          Text(result.averageText)
            .font(.system(size: 34, weight: .semibold, design: .rounded))
            .monospacedDigit()
          Text(target.unit).font(.caption2).foregroundStyle(.secondary)
        }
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
        Text("Jetzt").font(.caption2).foregroundStyle(.secondary)
        Text("\(next.title) \(next.durationText)").font(.footnote.weight(.semibold))
          .lineLimit(1).minimumScaleFactor(0.7)
        if let target = next.target {
          Text("\(target.rangeText) \(target.unit)").font(.caption2).foregroundStyle(.secondary)
        }
      } else {
        Text("Einheit geschafft").font(.footnote.weight(.semibold))
      }
      if let onBack {
        Spacer(minLength: 0)
        Button("Schritt zurück", action: onBack).font(.footnote.weight(.semibold))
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

/// Pause, lap, end, water lock, and beside them the map's settings and the
/// avalanche bulletins, where there are any; below them the weather in a line
struct ControlsView: View {
  @Binding var selection: Int
  /// Where a tap on pause or lap leads back to
  let mainPage: Int
  let onSetUpMap: (() -> Void)?
  let onReadBulletin: (() -> Void)?
  let onReadWeather: (() -> Void)?
  @Environment(WorkoutManager.self) private var workout
  @State private var confirmEnd = false

  var body: some View {
    // Not in a scroll view: it would take the crown from the pages
    VStack(spacing: isTight ? 5 : 8) {
      HStack(spacing: 8) {
        control(
          workout.state == .paused ? "Weiter" : "Pause",
          symbol: workout.state == .paused ? "play.fill" : "pause.fill", tint: .yellow
        ) {
          if workout.state == .paused { workout.resume() } else { workout.pause() }
          selection = mainPage
        }
        control(
          workout.hasSession ? "Nächster" : "Runde",
          symbol: workout.hasSession ? "forward.end.fill" : "flag.fill", tint: .blue
        ) {
          workout.lap()
          selection = mainPage
        }
        if let onSetUpMap {
          control("Karte", symbol: "map.fill", tint: .green, action: onSetUpMap)
        } else if onReadBulletin != nil {
          // Keeps the buttons of both rows under each other
          Color.clear.frame(maxWidth: .infinity, maxHeight: 1)
        }
      }
      HStack(spacing: 8) {
        control("Beenden", symbol: "stop.fill", tint: .red) { confirmEnd = true }
        control("Wassersperre", short: "Sperre", symbol: "drop.fill", tint: .cyan) {
          WKInterfaceDevice.current().enableWaterLock()
        }
        if let onReadBulletin {
          control("Lawinen", symbol: "mountain.2.fill", tint: .orange, action: onReadBulletin)
            .accessibilityHint("Öffnet den Lawinenlagebericht")
        } else if onSetUpMap != nil {
          Color.clear.frame(maxWidth: .infinity, maxHeight: 1)
        }
      }
      if let onReadWeather {
        WeatherLine(action: onReadWeather)
      }
      HStack(spacing: 12) { SensorStates(sport: workout.sport, isShort: true) }
    }
    .padding(.top, 4)
    .confirmationDialog("Aufzeichnung beenden?", isPresented: $confirmEnd) {
      Button("Speichern") { workout.end() }
      Button("Verwerfen", role: .destructive) { workout.discard() }
      Button("Abbrechen", role: .cancel) {}
    }
  }

  /// With the weather's line, the buttons leave it the room
  private var isTight: Bool { onReadWeather != nil }
  /// On the small watches, the symbols have to say it
  private var hasCaptions: Bool {
    !isTight || WKInterfaceDevice.current().screenBounds.height >= 220
  }

  private func control(
    _ title: String, short: String? = nil, symbol: String, tint: Color, action: @escaping () -> Void
  ) -> some View {
    VStack(spacing: isTight ? 1 : 4) {
      Button(action: action) {
        Image(systemName: symbol).font(isTight ? .title3 : .title2)
          .frame(maxWidth: .infinity, minHeight: isTight ? 34 : 44)
      }
      .tint(tint)
      .accessibilityLabel(title)
      // Three in a row leave no room for a long word
      if hasCaptions {
        Text(short ?? title).font(.caption2).lineLimit(1).minimumScaleFactor(0.7)
          .accessibilityHidden(true)
      }
    }
  }
}

/// After the end: the recording's figures
struct SummaryView: View {
  let summary: WorkoutSummary
  @Environment(WorkoutManager.self) private var workout

  private var delivery: String {
    if !Account.shared.isSignedIn {
      return "Nicht angemeldet: Die OpenAthlete-App auf dem iPhone holt das Training aus Apple Health."
    }
    if Outbox.shared.wasRefused {
      return "Der Server nahm das Training nicht an. Die OpenAthlete-App auf dem iPhone holt es aus Apple Health."
    }
    return Outbox.shared.waiting.isEmpty
      ? "In OpenAthlete angekommen."
      : "Wird an OpenAthlete gesendet. Ohne Netz holt die Uhr das später nach."
  }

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
            row("NGP Ø gesamt", "\(Format.pace(summary.normalizedGradedSpeed)) /km")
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
        Text(delivery)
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
