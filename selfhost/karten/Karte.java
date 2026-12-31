import com.onthegomap.planetiler.FeatureCollector;
import com.onthegomap.planetiler.FeatureMerge;
import com.onthegomap.planetiler.Planetiler;
import com.onthegomap.planetiler.Profile;
import com.onthegomap.planetiler.VectorTile;
import com.onthegomap.planetiler.config.Arguments;
import com.onthegomap.planetiler.geo.GeometryException;
import com.onthegomap.planetiler.reader.SourceFeature;
import com.onthegomap.planetiler.reader.osm.OsmElement;
import com.onthegomap.planetiler.reader.osm.OsmRelationInfo;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Pattern;

/**
 * The vector map of the watch: OpenStreetMap plus contour lines, tiles of zoom 8 to 14 that the watch enlarges.
 * README.md lists the layers; apps/watch draws them, so a change here needs one there.
 */
public class Karte implements Profile {

  private static final int MAX_ZOOM = 14;
  private static final double BUFFER = 4; // of 256 per tile = 64 of 4096

  public static void main(String... args) {
    Arguments arguments = Arguments.fromArgsOrConfigFile(args);
    Planetiler.create(arguments)
      .setProfile(new Karte())
      .addOsmSource("osm", Path.of("osm.pbf"))
      .addGeoPackageSource("EPSG:3857", "contours", Path.of("contours.gpkg"), null)
      .overwriteOutput(Path.of("map.pmtiles"))
      .run();
  }

  @Override
  public String name() {
    return "OpenAthlete Karte";
  }

  /** The credits of the height data depend on the area: build.py passes them on */
  @Override
  public String attribution() {
    String credits = System.getenv("KARTE_ATTRIBUTION");
    return credits == null || credits.isEmpty() ? OSM_ATTRIBUTION : credits;
  }

  // Relations, read before the ways that belong to them

  private record Trail(long id, String color, String ref) implements OsmRelationInfo {}

  private record Ride(long id, String kind, String ref) implements OsmRelationInfo {}

  private record Border(long id, int level) implements OsmRelationInfo {}

  @Override
  public List<OsmRelationInfo> preprocessOsmRelation(OsmElement.Relation relation) {
    if (relation.hasTag("type", "route") && relation.hasTag("route", "hiking", "foot")) {
      return List.of(new Trail(relation.id(), trailColor(relation), text(relation.getString("ref"))));
    }
    if (relation.hasTag("type", "route") && relation.hasTag("route", "bicycle", "mtb") &&
      !relation.hasTag("state", "proposed")) {
      String kind = relation.hasTag("route", "mtb") ? "mtb" : "cycle";
      return List.of(new Ride(relation.id(), kind, text(relation.getString("ref"))));
    }
    if (relation.hasTag("boundary", "administrative") && relation.hasTag("admin_level", "2", "4")) {
      return List.of(new Border(relation.id(), Integer.parseInt(relation.getString("admin_level"))));
    }
    return null;
  }

  private static final Set<String> COLORS =
    Set.of("red", "blue", "yellow", "green", "black", "white", "orange", "brown", "purple", "gray");
  private static final Pattern HEX = Pattern.compile("#[0-9a-f]{6}");

  /** osmc:symbol starts with the colour of the line on a map: "red:white:red_bar" */
  private static String trailColor(OsmElement.Relation relation) {
    String symbol = relation.getString("osmc:symbol");
    String color = color(symbol == null ? null : symbol.split(":", 2)[0]);
    return color != null ? color : color(relation.getString("colour"));
  }

  private static String color(String value) {
    if (value == null) {
      return null;
    }
    String color = value.trim().toLowerCase();
    if (color.matches("#[0-9a-f]{3}")) {
      color = color.replaceAll("([0-9a-f])", "$1$1");
    }
    return COLORS.contains(color) || HEX.matcher(color).matches() ? color : null;
  }

  // Features

  @Override
  public void processFeature(SourceFeature f, FeatureCollector out) {
    if ("contours".equals(f.getSource())) {
      long ele = Math.round(((Number) f.getTag("ele")).doubleValue());
      out.line("contour").setAttr("ele", ele)
        .setZoomRange(ele % 100 == 0 ? 11 : 13, MAX_ZOOM)
        .setBufferPixels(BUFFER).setMinPixelSize(0).setPixelTolerance(0.4).setPixelToleranceAtMaxZoom(0.2);
      return;
    }
    if (f.canBePolygon()) {
      area(f, out);
    }
    if (f.canBeLine()) {
      way(f, out);
      waterway(f, out);
      relations(f, out);
    }
    if (f.isPoint() || f.canBePolygon()) {
      poi(f, out);
      place(f, out);
    }
  }

  private static void area(SourceFeature f, FeatureCollector out) {
    if (f.hasTag("building") && !f.hasTag("building", "no")) {
      out.polygon("building").setMinZoom(MAX_ZOOM).setBufferPixels(BUFFER).setPixelToleranceAtMaxZoom(0.15);
      return;
    }
    if (f.hasTag("natural", "water") || f.hasTag("waterway", "riverbank") ||
      f.hasTag("landuse", "reservoir", "basin")) {
      if (!f.hasTag("intermittent", "yes") && !f.hasTag("covered", "yes")) {
        out.polygon("water").setMinZoom(8).setBufferPixels(BUFFER).setMinPixelSize(2)
          .setPixelTolerance(0.3).setPixelToleranceAtMaxZoom(0.1);
      }
      return;
    }
    String kind = land(f);
    if (kind != null) {
      out.polygon("land").setAttr("kind", kind).setMinZoom(8).setBufferPixels(BUFFER).setMinPixelSize(2)
        .setPixelTolerance(0.4).setPixelToleranceAtMaxZoom(0.2);
    }
  }

  private static String land(SourceFeature f) {
    String natural = switch (f.getString("natural", "")) {
      case "wood" -> "forest";
      case "scrub", "heath" -> "scrub";
      case "grassland", "fell" -> "grass";
      case "bare_rock" -> "rock";
      case "scree", "shingle" -> "scree";
      case "glacier" -> "glacier";
      case "wetland" -> "wetland";
      default -> null;
    };
    return natural != null ? natural : switch (f.getString("landuse", "")) {
      case "forest" -> "forest";
      case "meadow", "grass", "village_green", "recreation_ground" -> "grass";
      case "farmland", "orchard", "vineyard" -> "farmland";
      case "residential", "commercial", "industrial", "retail" -> "residential";
      default -> null;
    };
  }

  private static void waterway(SourceFeature f, FeatureCollector out) {
    boolean river = f.hasTag("waterway", "river", "canal");
    if ((river || f.hasTag("waterway", "stream")) && !f.hasTag("tunnel", "yes", "culvert")) {
      out.line("waterway").setAttr("kind", river ? "river" : "stream").setAttr("name", name(f))
        .setMinZoom(river ? 8 : 12).setBufferPixels(BUFFER).setMinPixelSize(0)
        .setPixelTolerance(0.4).setPixelToleranceAtMaxZoom(0.15);
    }
  }

  private static void way(SourceFeature f, FeatureCollector out) {
    String kind = null;
    int zoom = 12;
    String highway = f.getString("highway", "");
    if (f.hasTag("area", "yes") || f.hasTag("access", "private") && !f.hasTag("foot")) {
      return;
    }
    switch (highway) {
      case "motorway", "motorway_link" -> {
        kind = "motorway";
        zoom = highway.endsWith("_link") ? 12 : 8;
      }
      case "trunk", "primary" -> {
        kind = "major";
        zoom = 8;
      }
      case "secondary" -> {
        kind = "major";
        zoom = 10;
      }
      case "trunk_link", "primary_link", "secondary_link" -> kind = "major";
      case "tertiary" -> {
        kind = "minor";
        zoom = 11;
      }
      case "tertiary_link", "unclassified", "residential", "living_street", "road" -> kind = "minor";
      case "service" -> {
        if (!f.hasTag("service", "parking_aisle", "driveway", "drive-through")) {
          kind = "service";
          zoom = 13;
        }
      }
      case "track" -> kind = "track";
      case "path", "bridleway" -> kind = "path";
      case "footway", "steps", "pedestrian", "cycleway" -> {
        // Pavements and park ways must not look like mountain paths, unless they are graded like one
        if (f.hasTag("sac_scale") || f.hasTag("trail_visibility")) {
          kind = "path";
        } else if (!f.hasTag("footway", "sidewalk", "crossing")) {
          kind = "footway";
          zoom = 13;
        }
      }
      case "via_ferrata" -> kind = "via_ferrata";
      default -> {
        // Not a road: looked at below
      }
    }
    Integer sac = sac(f.getString("sac_scale", ""));
    if (kind == null && f.hasTag("railway", "rail", "narrow_gauge", "light_rail", "funicular", "tram") &&
      !f.hasTag("service", "yard", "siding", "spur", "crossover")) {
      kind = "rail";
      zoom = f.hasTag("railway", "rail") ? 9 : 12;
    }
    if (kind == null && f.hasTag("aerialway", "cable_car", "gondola", "mixed_lift", "chair_lift", "drag_lift", "t-bar",
      "j-bar", "platter", "rope_tow", "magic_carpet")) {
      kind = "lift";
      zoom = f.hasTag("aerialway", "cable_car", "gondola") ? 11 : 12;
    }
    if (kind != null) {
      var line = line(f, out, kind, zoom).setAttr("sac", sac);
      if (Set.of("minor", "service", "track", "path", "footway").contains(kind)) {
        line.setAttrWithMinzoom("surface", surface(f), 13).setAttrWithMinzoom("bike", bike(f), 13)
          .setAttrWithMinzoom("mtb", mtb(f.getString("mtb:scale", "")), 13);
      }
    }
    if (f.hasTag("piste:type", "downhill", "nordic", "skitour", "sled")) {
      line(f, out, "piste", 12)
        .setAttr("type", f.getString("piste:type"))
        .setAttr("difficulty", text(f.getString("piste:difficulty")));
    }
  }

  private static FeatureCollector.Feature line(SourceFeature f, FeatureCollector out, String kind, int zoom) {
    return out.line("way").setAttr("kind", kind)
      // Names cost space, and nobody reads one before the lines have room
      .setAttrWithMinzoom("name", name(f), 13)
      .setAttrWithMinzoom("ref", text(f.getString("ref")), 11)
      .setAttr("tunnel", f.hasTag("tunnel", "yes") ? true : null)
      .setMinZoom(zoom).setBufferPixels(BUFFER).setMinPixelSize(0)
      .setPixelTolerance(0.4).setPixelToleranceAtMaxZoom(0.1);
  }

  private static Integer sac(String scale) {
    return switch (scale) {
      case "strolling", "hiking" -> 1;
      case "mountain_hiking" -> 2;
      case "demanding_mountain_hiking" -> 3;
      case "alpine_hiking" -> 4;
      case "demanding_alpine_hiking" -> 5;
      case "difficult_alpine_hiking" -> 6;
      default -> null;
    };
  }

  /** What matters to thin tyres; of a road or a track nobody described, only what its kind says */
  private static String surface(SourceFeature f) {
    return switch (f.getString("surface", "")) {
      case "asphalt", "paved", "concrete", "concrete:plates", "concrete:lanes", "paving_stones", "chipseal" -> "paved";
      case "" -> f.hasTag("tracktype", "grade1") ? "paved" :
        f.hasTag("tracktype", "grade2", "grade3", "grade4", "grade5") ? "unpaved" : null;
      default -> "unpaved";
    };
  }

  private static String bike(SourceFeature f) {
    if (f.hasTag("bicycle", "no", "private", "dismount", "use_sidepath")) {
      return "no";
    }
    return f.hasTag("highway", "cycleway") || f.hasTag("bicycle", "designated") ? "yes" : null;
  }

  /** The single trail scale: "2", "2+" and "2-" are 2 */
  private static Integer mtb(String scale) {
    return scale.matches("[0-6][+-]?") ? Integer.valueOf(scale.substring(0, 1)) : null;
  }

  private static void relations(SourceFeature f, FeatureCollector out) {
    // One line per colour, however many routes of that colour share the way
    Map<String, Set<String>> trails = new LinkedHashMap<>();
    for (var member : f.relationInfo(Trail.class)) {
      Trail trail = member.relation();
      var refs = trails.computeIfAbsent(trail.color() == null ? "" : trail.color(), c -> new TreeSet<>());
      if (trail.ref() != null) {
        refs.add(trail.ref());
      }
    }
    trails.forEach((color, refs) -> route(out, "trail", refs).setAttr("color", color.isEmpty() ? null : color));

    // The same for those on wheels, by their kind
    Map<String, Set<String>> rides = new LinkedHashMap<>();
    for (var member : f.relationInfo(Ride.class)) {
      Ride ride = member.relation();
      var refs = rides.computeIfAbsent(ride.kind(), k -> new TreeSet<>());
      if (ride.ref() != null) {
        refs.add(ride.ref());
      }
    }
    rides.forEach((kind, refs) -> route(out, "cycle", refs).setAttr("kind", kind));

    f.relationInfo(Border.class).stream().mapToInt(member -> member.relation().level()).min()
      .ifPresent(level -> out.line("boundary").setAttr("level", level)
        .setMinZoom(8).setBufferPixels(BUFFER).setMinPixelSize(0)
        .setPixelTolerance(0.4).setPixelToleranceAtMaxZoom(0.2));
  }

  private static FeatureCollector.Feature route(FeatureCollector out, String layer, Set<String> refs) {
    return out.line(layer)
      .setAttrWithMinzoom("ref", refs.isEmpty() ? null : String.join(" / ", refs.stream().limit(3).toList()), 13)
      .setMinZoom(11).setBufferPixels(BUFFER).setMinPixelSize(0)
      .setPixelTolerance(0.4).setPixelToleranceAtMaxZoom(0.1);
  }

  private static void poi(SourceFeature f, FeatureCollector out) {
    String name = name(f);
    boolean known = f.hasTag("wikidata") || f.hasTag("wikipedia");
    if (f.hasTag("natural", "peak", "volcano")) {
      point(f, out, "poi", "peak", name == null ? 5 : known ? 1 : 3, name == null ? 13 : known ? 9 : 11);
    } else if (f.hasTag("natural", "saddle") || f.hasTag("mountain_pass", "yes")) {
      point(f, out, "poi", "saddle", name == null ? 5 : known ? 2 : 4, name == null ? 14 : 12);
    } else if (f.hasTag("tourism", "alpine_hut")) {
      point(f, out, "poi", "hut", 1, 10);
    } else if (f.hasTag("tourism", "wilderness_hut") ||
      f.hasTag("amenity", "shelter") && !f.hasTag("shelter_type", "public_transport", "picnic_shelter")) {
      point(f, out, "poi", "shelter", f.hasTag("tourism") ? 2 : 4, f.hasTag("tourism") ? 12 : 13);
    } else if (f.hasTag("amenity", "drinking_water") || f.hasTag("drinking_water", "yes") &&
      f.hasTag("natural", "spring") || f.hasTag("drinking_water", "yes") && f.hasTag("amenity", "fountain")) {
      point(f, out, "poi", "water", 2, 13);
    } else if (f.hasTag("natural", "spring") && !f.hasTag("drinking_water", "no")) {
      // Nobody says that one can drink it: the watch must be able to tell the two apart
      point(f, out, "poi", "spring", 4, 14);
    } else if (f.hasTag("railway", "station", "halt") && !f.hasTag("station", "miniature")) {
      point(f, out, "poi", "station", 1, 11);
    } else if (f.hasTag("railway", "tram_stop")) {
      point(f, out, "poi", "tram", 4, 14);
    } else if (f.hasTag("aerialway", "station")) {
      point(f, out, "poi", "lift", 3, 13);
    } else if (f.hasTag("amenity", "parking") && !f.hasTag("access", "private", "no", "customers", "permit") &&
      !f.hasTag("parking", "street_side", "lane", "underground")) {
      point(f, out, "poi", "parking", name == null ? 4 : 3, 13);
    } else if (f.hasTag("amenity", "bus_station") || f.hasTag("highway", "bus_stop")) {
      point(f, out, "poi", "bus", f.hasTag("amenity") ? 3 : 4, f.hasTag("amenity") ? 13 : 14);
    } else if (f.hasTag("amenity", "restaurant", "cafe", "pub", "biergarten", "fast_food", "bar")) {
      point(f, out, "poi", "food", 4, 14);
    } else if (f.hasTag("shop", "supermarket", "convenience", "bakery", "butcher", "farm", "kiosk", "deli",
      "greengrocer")) {
      point(f, out, "poi", "shop", 4, 14);
    } else if (f.hasTag("tourism", "camp_site", "caravan_site")) {
      point(f, out, "poi", "camp", 3, 13);
    } else if (f.hasTag("tourism", "viewpoint")) {
      point(f, out, "poi", "viewpoint", name == null ? 5 : 3, 13);
    } else if (f.hasTag("amenity", "toilets") && !f.hasTag("access", "private", "customers")) {
      point(f, out, "poi", "toilets", 4, 14);
    } else if (f.hasTag("amenity", "hospital")) {
      point(f, out, "poi", "hospital", 1, 12);
    }
  }

  private static void place(SourceFeature f, FeatureCollector out) {
    if (name(f) == null) {
      return;
    }
    if (f.isPoint()) {
      switch (f.getString("place", "")) {
        case "city" -> point(f, out, "place", "city", 1, 8);
        case "town" -> point(f, out, "place", "town", 2, 8);
        case "village" -> point(f, out, "place", "village", 3, 10);
        case "suburb" -> point(f, out, "place", "village", 4, 12);
        case "hamlet", "isolated_dwelling", "farm" -> point(f, out, "place", "hamlet", 4, 13);
        case "locality" -> point(f, out, "place", "locality", 5, 13);
        default -> {
          // Quarters, islands and the like are not on the map
        }
      }
    } else if (f.hasTag("natural", "water", "glacier")) {
      // A tile holds only its part of a lake: the name needs a point of its own
      boolean lake = f.hasTag("natural", "water");
      out.innermostPoint("place").setAttr("kind", lake ? "lake" : "glacier").setAttr("name", name(f))
        .setAttr("rank", lake ? 3 : 4).setMinZoom(Math.clamp(out.getMinZoomForPixelSize(24), 9, MAX_ZOOM))
        .setBufferPixels(BUFFER);
    }
  }

  private static void point(SourceFeature f, FeatureCollector out, String layer, String kind, int rank, int zoom) {
    Integer ele = ele(f.getString("ele"));
    var feature = (f.isPoint() ? out.point(layer) : out.pointOnSurface(layer))
      .setAttr("kind", kind).setAttr("name", name(f)).setAttr("ele", ele).setAttr("rank", rank)
      .setZoomRange(zoom, MAX_ZOOM)
      .setBufferPixels(BUFFER)
      // The first of a tile are the most important ones, among peaks the highest
      .setSortKey(rank * 10_000 - (ele == null ? 0 : Math.clamp(ele, 0, 9_000)));
    if ("peak".equals(kind)) {
      // Below zoom 13 only the most important peak of every 64th of a tile
      feature.setPointLabelGridSizeAndLimit(12, 32, 1).setBufferPixels(32);
    }
  }

  private static String name(SourceFeature f) {
    String german = text(f.getString("name:de"));
    return german != null ? german : text(f.getString("name"));
  }

  private static String text(String value) {
    return value == null || value.isBlank() ? null : value.trim();
  }

  private static final Pattern ELE = Pattern.compile("^\\s*(-?\\d{1,4})(?:[.,]\\d+)?\\s*(?:m|müNN)?\\s*$");

  /** "2962.06", "2962 m", but not "2.962" or a list */
  static Integer ele(String value) {
    if (value == null) {
      return null;
    }
    var match = ELE.matcher(value);
    return match.matches() ? Integer.valueOf(match.group(1)) : null;
  }

  // Tiles

  @Override
  public List<VectorTile.Feature> postProcessLayerFeatures(String layer, int zoom, List<VectorTile.Feature> items)
    throws GeometryException {
    boolean last = zoom == MAX_ZOOM;
    return switch (layer) {
      case "contour" -> FeatureMerge.mergeLineStrings(items, last ? 4 : 8, last ? 0.2 : 0.4, BUFFER);
      case "way", "waterway", "trail", "cycle", "boundary" ->
        FeatureMerge.mergeLineStrings(items, last ? 0 : 1, last ? 0.1 : 0.4, BUFFER);
      case "land", "water" -> last ? FeatureMerge.mergeMultiPolygon(items) :
        FeatureMerge.mergeNearbyPolygons(items, 4, 4, 0.5, 0.5);
      case "building" -> FeatureMerge.mergeMultiPolygon(items);
      default -> items;
    };
  }
}
