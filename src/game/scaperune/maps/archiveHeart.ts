import { Ground } from "../Ground";
import { SealRegion, assertReachable, sealFrom } from "../collision";
import { MAP_SQUARE_SIZE, TILE_BLOCKED } from "../format";
import type { GeneratedMap } from "../generator";
import { LOC_FLOOR_DECORATION, LOC_NORMAL } from "../mapBuild";
import { BuildContext, MapPoint, MapRecipe } from "../recipe";
import { digFloorPit } from "./wardensFloor";

// The Archive's Heart: where Ocellus fights to take Guthix's place (content/ocellus.ts,
// docs/design/ocellus.md, 5). Our own arena, built from the Fractured Archive's kit, not cut from
// its real room (map square 64,88, level 1, a plain octagon on a corridor):
// - The platform, an octagon 27 tiles across, with the Heart, a 5 by 5 dais, in its middle, and
//   seams from the Heart to the rim north, south, east and west that split it into quadrants.
//   Stepping stones cross each seam twice. The seams and the diagonals are the purple spokes of a
//   compass rose, as the real room's floor has one.
// - Four islands, 7 by 7, four tiles of void off its diagonal faces, each with its shelves, a
//   brazier and a gate, its twin on the platform's rim across the gap.
// - The bridge in from the south, where the player starts.
// - The rest is the void: black, nothing drawn.
//
// Everything walked on is a floor the game draws and moves (MapDef.floor, FloorDef; the fight's
// floor is in content/archiveHeart.ts), as the Wardens' is: a bridge of the hidden floor on level 1
// over a pit, and what the fight takes away falls into it. The floor's tiles are this file's
// ARCHIVE_HEART.ascii, one character a tile, so the content can name its parts as groups. Scenery
// stands on level 1 too, on the bridge, as the Wardens' last platform does.
//
// Arena tiles below are the arena square's own, 0 to 63 from its south-west corner, which is what
// ARCHIVE_HEART exports. The grid has a square of void round it.

const MAP_X = 90;
const MAP_Y = 80;
const SQUARES = 3;
const MARGIN = 1;
const SIZE = SQUARES * MAP_SQUARE_SIZE;
// The grid tile of arena tile 0,0
const A = MARGIN * MAP_SQUARE_SIZE;

// The floor stands this high over its pit, nine tiles deep, as the Wardens' does
const FLOOR_HEIGHT = 200;
const PIT_HEIGHT = 56;

type Rect = { x0: number; y0: number; x1: number; y1: number };
type Tile = { x: number; y: number };

// The platform's middle tile: everything's mirrored about it
const MID = 32;
// The platform's square, both ends in: 27 across
const PLATFORM: Rect = { x0: 19, y0: 19, x1: 45, y1: 45 };
// Its corners cut off at 45 degrees: a tile's in when its steps in from the nearer edge each way
// come to this many (so the diagonal faces are as long as the straight ones, 11 tiles)
const CORNER_CUT = 8;
// The Heart: 5 by 5 in the middle
const HEART_HALF = 2;
// The seams: 3 wide, the Heart's middle three (the design's 2 wouldn't sit in the middle of an
// odd platform)
const SEAM_HALF = 1;
// The stepping stones across each seam: 2 tiles along it, the seam's width across, from these
// tiles out from the middle
const STONES_AT = [5, 9];
const STONE_LENGTH = 2;
// The islands, 7 by 7: the north-east one's south-west tile; the others mirror it
const ISLAND = 7;
const ISLAND_NEAR = 46;
// The bridge: 3 wide up the middle, from its south end to the platform's south edge
const BRIDGE: Rect = { x0: MID - 1, y0: 10, x1: MID + 1, y1: PLATFORM.y0 - 1 };
// The floor's box, both ends in: the islands, the bridge and the platform, with a tile of void
// round them for what stands at their edges
const BOX: Rect = { x0: 11, y0: 9, x1: 53, y1: 53 };

// The player starts at the bridge's south end; Ocellus stands on the Heart, 20 north
const START: Tile = { x: MID, y: BRIDGE.y0 + 2 };

// The quadrants and islands, by the diagonal they're on: x and y signs from the middle
const CORNERS = [
    { name: "ne", sx: 1, sy: 1 },
    { name: "nw", sx: -1, sy: 1 },
    { name: "se", sx: 1, sy: -1 },
    { name: "sw", sx: -1, sy: -1 },
] as const;
export type ArchiveCorner = (typeof CORNERS)[number]["name"];
// The seams, by the way they run from the Heart
const SEAMS = [
    { name: "n", dx: 0, dy: 1 },
    { name: "e", dx: 1, dy: 0 },
    { name: "s", dx: 0, dy: -1 },
    { name: "w", dx: -1, dy: 0 },
] as const;
export type ArchiveSeam = (typeof SEAMS)[number]["name"];

// A tile's character in ARCHIVE_HEART.ascii: what it is, for the floor's rules
export const ARCHIVE_CHARS = {
    void: ".",
    heart: "H",
    // A quadrant's plain floor, and the diagonal spoke of the rose through it
    quadrant: { ne: "a", nw: "b", se: "c", sw: "d" } as Record<ArchiveCorner, string>,
    spoke: { ne: "A", nw: "B", se: "C", sw: "D" } as Record<ArchiveCorner, string>,
    // A seam's floor, and its stepping stones
    seam: { n: "n", e: "e", s: "s", w: "w" } as Record<ArchiveSeam, string>,
    stone: { n: "1", e: "2", s: "3", w: "4" } as Record<ArchiveSeam, string>,
    // An island's floor, and the tiles its scenery stands on (blocked)
    island: { ne: "i", nw: "j", se: "k", sw: "l" } as Record<ArchiveCorner, string>,
    scenery: { ne: "I", nw: "J", se: "K", sw: "L" } as Record<ArchiveCorner, string>,
    // A quadrant's ruin: one of the Archive's pillars still standing on it (blocked)
    ruin: { ne: "W", nw: "X", se: "Y", sw: "Z" } as Record<ArchiveCorner, string>,
    bridge: "r",
};

// The ruins: one pillar on each quadrant, this many tiles out from the middle east or west and
// north or south (between the Rending Charge's spokes, off the diagonal the gates are on)
const RUIN_AT = { x: 4, y: 8 };

// The platform's heights, in tiles (FloorDef.levels). Round the Heart, PLATEAU tiles out each
// way, one level (the phase 4 disc is in it, so his chains and the Beam can be stepped off any
// way, and the Hand crossed near the Heart), and the Heart a dais on it, up stairs on each of its
// sides. Past the plateau the quadrants are slabs: the north ones high, the south ones low, the
// seams east and west a slope between them, each joined to the plateau by a ramp all along its
// edge, and a terrace TERRACE tiles out north and south higher still, or lower, up ramps at the
// seam's stone and either side (chokes). Once the seams fall, the stones and the Heart's stairs
// are the only ways between quadrants. It rises to the north, as the camera likes. The islands are stacks at
// heights of their own (the map's ground under them, ISLAND_RAISE). docs/design/ocellus.md, 5.
const LEVEL = { low: -0.25, south: 0.25, plateau: 0.75, north: 1.25, high: 1.75, heart: 1.5 };
const PLATEAU = 6;
const TERRACE = 10;
// Where the terraces' ramps are, tiles out from the middle east or west (both ends in)
const TERRACE_RAMPS: [number, number][] = [
    [0, 1],
    [5, 7],
];
const ISLAND_RAISE: Record<ArchiveCorner, number> = { ne: 2.25, nw: 1.5, se: -0.5, sw: -1 };
// Map height units a tile
const HEIGHT_UNITS = 16;

const inRect = ({ x0, y0, x1, y1 }: Rect, x: number, y: number) =>
    x >= x0 && x <= x1 && y >= y0 && y <= y1;

function inPlatform(x: number, y: number): boolean {
    if (!inRect(PLATFORM, x, y)) {
        return false;
    }
    const u = Math.min(x - PLATFORM.x0, PLATFORM.x1 - x);
    const v = Math.min(y - PLATFORM.y0, PLATFORM.y1 - y);
    return u + v >= CORNER_CUT;
}

function islandRect(sx: number, sy: number): Rect {
    const near = (s: number) => (s > 0 ? ISLAND_NEAR : 2 * MID - ISLAND_NEAR - ISLAND + 1);
    return {
        x0: near(sx),
        y0: near(sy),
        x1: near(sx) + ISLAND - 1,
        y1: near(sy) + ISLAND - 1,
    };
}

// An island's outer corner, and the tiles along its two outer edges either side of it
const islandOuter = (sx: number, sy: number): Tile => {
    const r = islandRect(sx, sy);
    return { x: sx > 0 ? r.x1 : r.x0, y: sy > 0 ? r.y1 : r.y0 };
};

// What stands on an island's outer edges, blocked: its shelves, 3 long, one along each outer edge
// from the tile next to the corner, and the brazier on the corner
function islandScenery(sx: number, sy: number): { x: number; y: number; along: "x" | "y" }[] {
    const corner = islandOuter(sx, sy);
    return [
        // Along the outer row, then the outer column, stepping in from the corner
        { x: corner.x - sx * 3, y: corner.y, along: "x" as const },
        { x: corner.x, y: corner.y - sy * 3, along: "y" as const },
    ];
}

function sceneryTiles(sx: number, sy: number): Tile[] {
    const tiles: Tile[] = [islandOuter(sx, sy)];
    for (const shelf of islandScenery(sx, sy)) {
        for (let i = -1; i <= 1; i++) {
            tiles.push(
                shelf.along === "x"
                    ? { x: shelf.x + i, y: shelf.y }
                    : { x: shelf.x, y: shelf.y + i },
            );
        }
    }
    return tiles;
}

// A number from 0 to 1 for a tile, the same east and west of the middle
function tileHash(dx: number, dy: number): number {
    let h = Math.imul((Math.abs(dx) * 73856093) ^ ((dy + 64) * 19349663), 2654435761) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// Whether a ramp up a terrace is at a tile, or one in front of it or behind it
const onTerraceRamp = (dx: number, dy: number, rows: number) =>
    Math.abs(Math.abs(dy) - TERRACE) <= rows &&
    TERRACE_RAMPS.some(([a, b]) => Math.abs(dx) >= a && Math.abs(dx) <= b);

// The platform's edge broken off here and there: a tile on its rim (or one in) gone, but never
// a seam's, a gate mouth's or what's round it, nor a terrace's ramp or where it's walked onto
function brokenOff(x: number, y: number): boolean {
    const dx = x - MID;
    const dy = y - MID;
    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    if (ax <= SEAM_HALF || ay <= SEAM_HALF || onTerraceRamp(dx, dy, 1)) {
        return false;
    }
    const mouth = CORNER_CUT / 2 + 5;
    if (Math.abs(ax - mouth) <= 1 && Math.abs(ay - mouth) <= 1) {
        return false;
    }
    const half = (PLATFORM.x1 - PLATFORM.x0) / 2;
    const edge = Math.min(half - ax, half - ay, 2 * half - CORNER_CUT - ax - ay);
    const h = tileHash(dx, dy);
    return (edge === 0 && h < 0.42) || (edge === 1 && h < 0.1);
}

// On the platform, its rim broken: a tile that's lost both its neighbours one way goes too
function onPlatform(x: number, y: number): boolean {
    if (!inPlatform(x, y) || brokenOff(x, y)) {
        return false;
    }
    const kept = (tx: number, ty: number) => inPlatform(tx, ty) && !brokenOff(tx, ty);
    const across = (kept(x - 1, y) ? 1 : 0) + (kept(x + 1, y) ? 1 : 0);
    const along = (kept(x, y - 1) ? 1 : 0) + (kept(x, y + 1) ? 1 : 0);
    return across + along >= 2;
}

function charAt(x: number, y: number): string {
    const dx = x - MID;
    const dy = y - MID;
    if (onPlatform(x, y)) {
        if (Math.abs(dx) <= HEART_HALF && Math.abs(dy) <= HEART_HALF) {
            return ARCHIVE_CHARS.heart;
        }
        for (const seam of SEAMS) {
            const along = seam.dx * dx + seam.dy * dy;
            const across = seam.dx * dy + seam.dy * dx;
            if (along > 0 && Math.abs(across) <= SEAM_HALF) {
                const stone = STONES_AT.some((at) => along >= at && along < at + STONE_LENGTH);
                return (stone ? ARCHIVE_CHARS.stone : ARCHIVE_CHARS.seam)[seam.name];
            }
        }
        const corner = CORNERS.find((c) => Math.sign(dx) === c.sx && Math.sign(dy) === c.sy)!;
        if (Math.abs(dx) === RUIN_AT.x && Math.abs(dy) === RUIN_AT.y) {
            return ARCHIVE_CHARS.ruin[corner.name];
        }
        const spoke = Math.abs(dx) === Math.abs(dy);
        return (spoke ? ARCHIVE_CHARS.spoke : ARCHIVE_CHARS.quadrant)[corner.name];
    }
    if (inRect(BRIDGE, x, y)) {
        return ARCHIVE_CHARS.bridge;
    }
    for (const corner of CORNERS) {
        if (inRect(islandRect(corner.sx, corner.sy), x, y)) {
            const blocked = sceneryTiles(corner.sx, corner.sy).some((t) => t.x === x && t.y === y);
            return (blocked ? ARCHIVE_CHARS.scenery : ARCHIVE_CHARS.island)[corner.name];
        }
    }
    return ARCHIVE_CHARS.void;
}

// A tile's height in tiles and its ramp's way up ("^" north, "v" south), on the platform and the
// bridge (FloorDef.levels); undefined off them (the islands' heights are the map's ground)
function levelAt(
    x: number,
    y: number,
): { height: number; ramp?: "^" | "v" | ">" | "<" } | undefined {
    const ch = charAt(x, y);
    if (ch === ARCHIVE_CHARS.void || Object.values(ARCHIVE_CHARS.island).includes(ch)) {
        return undefined;
    }
    if (Object.values(ARCHIVE_CHARS.scenery).includes(ch)) {
        return undefined;
    }
    const dx = x - MID;
    const dy = y - MID;
    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    const { low, south, plateau, north, high, heart } = LEVEL;
    if (ch === ARCHIVE_CHARS.heart) {
        return { height: heart };
    }
    const stair = (plateau + heart) / 2;
    // The Heart's stairs, a step up on each side, and its corners a landing between them, so
    // they're walked round as one
    if (Math.max(ax, ay) === HEART_HALF + 1) {
        if (ax === ay) {
            return { height: stair };
        }
        const ramp = ay > ax ? (dy > 0 ? "v" : "^") : dx > 0 ? "<" : ">";
        return { height: stair, ramp };
    }
    if (Math.max(ax, ay) <= PLATEAU) {
        return { height: plateau };
    }
    // The seams east and west run out from the plateau at its level, to the rim
    if (ay <= SEAM_HALF) {
        return { height: plateau };
    }
    const slab = dy > 0 ? north : south;
    // and the slabs north and south of them ramp up or down to them all along
    if (ay === SEAM_HALF + 1 && ax > PLATEAU) {
        return { height: (plateau + slab) / 2, ramp: dy > 0 ? "^" : "^" };
    }
    // Off the plateau to a slab, a ramp all along its edge (up to the north from the plateau's
    // north and south sides, and out or in from its east and west ones): no ledge in the way till
    // the Archive breaks up, as the floor's whole and he's at his most
    if (ay === PLATEAU + 1 && ax <= PLATEAU) {
        return { height: (plateau + slab) / 2, ramp: "^" };
    }
    if (ax === PLATEAU + 1 && ay <= PLATEAU) {
        const up = dx > 0 === slab > plateau ? ">" : "<";
        return { height: (plateau + slab) / 2, ramp: up };
    }
    if (dy > 0) {
        if (dy > TERRACE) {
            return { height: high };
        }
        if (dy === TERRACE) {
            return { height: (north + high) / 2, ramp: "^" };
        }
        return { height: north };
    }
    if (dy < -TERRACE) {
        return { height: low };
    }
    if (dy === -TERRACE) {
        // With no terrace under it, it's the slab's above
        return onPlatform(x, y - 1) ? { height: (low + south) / 2, ramp: "^" } : { height: south };
    }
    return { height: south };
}

// The levels as FloorDef.levels has them: a character a height, and the ramps, over the box
function floorLevels(): { ascii: string[]; heights: Record<string, number>; ramps: string[] } {
    const names = "abcdefghijklmnopqrstuvwxyz";
    const byHeight = new Map<number, string>();
    const ascii: string[] = [];
    const ramps: string[] = [];
    for (let y = BOX.y1; y >= BOX.y0; y--) {
        let row = "";
        let rampRow = "";
        for (let x = BOX.x0; x <= BOX.x1; x++) {
            const level = levelAt(x, y);
            if (!level) {
                row += ".";
                rampRow += ".";
                continue;
            }
            const key = Math.round(level.height * 10000) / 10000;
            if (!byHeight.has(key)) {
                byHeight.set(key, names[byHeight.size]);
            }
            row += byHeight.get(key)!;
            rampRow += level.ramp ?? ".";
        }
        ascii.push(row);
        ramps.push(rampRow);
    }
    const heights: Record<string, number> = {};
    for (const [height, name] of byHeight) {
        heights[name] = height;
    }
    return { ascii, heights, ramps };
}

// The floor's tiles, a row a string from the north, over the box: FloorDef.ascii
function floorAscii(): string[] {
    const rows: string[] = [];
    for (let y = BOX.y1; y >= BOX.y0; y--) {
        let row = "";
        for (let x = BOX.x0; x <= BOX.x1; x++) {
            row += charAt(x, y);
        }
        rows.push(row);
    }
    return rows;
}

// The gates, a pair on each diagonal: one in the void just off the rim's diagonal face, its mouth
// the rim's tile in front of it, and its twin in the void just off the island's inner corner,
// facing it across the gap (four void tiles between rim and island). Portals are a later step of
// the fight: for now they're scenery, dormant.
function gatePair(sx: number, sy: number) {
    // The face's middle tile: CORNER_CUT steps in from the corner, half each way
    const half = CORNER_CUT / 2;
    const rimMouth = {
        x: sx > 0 ? PLATFORM.x1 - half : PLATFORM.x0 + half,
        y: sy > 0 ? PLATFORM.y1 - half : PLATFORM.y0 + half,
    };
    const island = islandRect(sx, sy);
    const islandMouth = { x: sx > 0 ? island.x0 : island.x1, y: sy > 0 ? island.y0 : island.y1 };
    return {
        rim: { x: rimMouth.x + sx, y: rimMouth.y + sy, mouth: rimMouth },
        island: { x: islandMouth.x - sx, y: islandMouth.y - sy, mouth: islandMouth },
    };
}

// What the fight reads: where everything is, in arena tiles (add origin for world tiles). The
// fight never hard-codes a tile.
export const ARCHIVE_HEART = {
    // World tile of arena tile 0,0
    origin: { x: (MAP_X + MARGIN) * MAP_SQUARE_SIZE, y: (MAP_Y + MARGIN) * MAP_SQUARE_SIZE },
    // The platform's middle tile, the Heart's: where Ocellus stands
    middle: { x: MID, y: MID },
    start: START,
    // The boss's square: the platform's
    bossArena: { x: PLATFORM.x0, y: PLATFORM.y0, size: PLATFORM.x1 - PLATFORM.x0 + 1 },
    platform: PLATFORM,
    heart: {
        x0: MID - HEART_HALF,
        y0: MID - HEART_HALF,
        x1: MID + HEART_HALF,
        y1: MID + HEART_HALF,
    },
    bridge: BRIDGE,
    islands: Object.fromEntries(CORNERS.map((c) => [c.name, islandRect(c.sx, c.sy)])) as Record<
        ArchiveCorner,
        Rect
    >,
    // Each pair's two gates (their loc's tile) and the tile in front of each, its mouth
    gates: CORNERS.map((c) => ({ corner: c.name, ...gatePair(c.sx, c.sy) })),
    // The floor's box and its tiles (FloorDef.rect and ascii), ARCHIVE_CHARS saying what each is
    box: BOX,
    ascii: floorAscii(),
    // Each tile's height and ramp (FloorDef.levels), and the heights the platform's parts stand at
    levels: floorLevels(),
    heights: LEVEL,
    terrace: TERRACE,
    ruinAt: RUIN_AT,
    islandRaise: ISLAND_RAISE,
};

// MapDef.bossArena, in world tiles
export const ARCHIVE_HEART_BOSS_ARENA = {
    baseX: ARCHIVE_HEART.origin.x + ARCHIVE_HEART.bossArena.x,
    baseY: ARCHIVE_HEART.origin.y + ARCHIVE_HEART.bossArena.y,
    size: ARCHIVE_HEART.bossArena.size,
};

// The kit, as the cache's ids (ObjectID, TFA_*). The islands' shelves (SHELF_ARCHIVE01_DEFAULT01
// and 02, 1 by 3) and the brazier on its outer corner (BRAZIER_GUTHIXIAN01_FINAL01, a floor
// decoration, and its flame, BRAZIER_GUTHIXIAN_FLAME01, which burns on its own animation)
const SHELVES = [62777, 62778];
const BRAZIER = 62894;
const BRAZIER_FLAME = 62895;
// The roots of Guthix grown over the platform's eight corners and into the void
// (ROOT_GUTHIXIAN01_LARGE01 and 02)
const ROOTS = [62769, 62770];
// The gates: OCELLUS_QUADRANT_WALL_INACTIVE, the orange one (the active is purple), 2 by 1, laid
// diagonally (type 11) along the face it's on
export const GATE = 62684;
const LOC_DIAGONAL = 11;
// The Archive's own walls round the rim, the real room's straight pieces
// (TFA_WALLKIT_ARCHIVE03_STRAIGHT01 and 02, 3 by 11, 770 triangles, 6.8 tiles up and 6 down): one
// along the north face, standing on the void a tile out, and one sunk along each of the east and
// west faces, so they don't loom
export const WALLS = [62927, 62928];
// Each wall's south-west tile, its turn, and how far its ground's raised or sunk (tiles)
const RIM_WALLS: { x: number; y: number; rotation: number; raise: number; id: number }[] = [
    { x: 27, y: PLATFORM.y1 + 2, rotation: 1, raise: LEVEL.high + 0.25, id: WALLS[0] },
    { x: PLATFORM.x1 + 2, y: 27, rotation: 2, raise: -2, id: WALLS[1] },
    { x: PLATFORM.x0 - 4, y: 27, rotation: 0, raise: -2, id: WALLS[1] },
];

// What blocks, [loc id, tiles across, tiles deep] unturned: the build's sizes without the cache
type Solid = [id: number, sizeX: number, sizeY: number];
export const SOLID_LOCS: Solid[] = [
    [SHELVES[0], 1, 3],
    [SHELVES[1], 1, 3],
    [BRAZIER, 1, 1],
    [ROOTS[0], 1, 1],
    [ROOTS[1], 1, 1],
    [GATE, 2, 1],
    [BRAZIER_FLAME, 1, 1],
];
// The walls stand on the void, and block nothing of their own
export const WALK_THROUGH: number[] = [...WALLS];

// A loc on the floor's level (the bridge's, level 1), at an arena tile
function place(ground: Ground, id: number, type: number, rotation: number, x: number, y: number) {
    ground.grid.locs.push({ id, type, rotation, level: 1, x: A + x, y: A + y });
}

// The islands' scenery: a shelf along each outer edge facing in, and the brazier lit on the corner
function placeIslands(ground: Ground): void {
    CORNERS.forEach(({ sx, sy }, i) => {
        islandScenery(sx, sy).forEach((shelf, j) => {
            // A shelf is 1 by 3 unturned, its books facing west; a turn faces them north, two east,
            // three south. Along a row it's turned a quarter (or three): its books face the island.
            const rotation = shelf.along === "x" ? (sy > 0 ? 3 : 1) : sx > 0 ? 0 : 2;
            const sw =
                shelf.along === "x"
                    ? { x: shelf.x - 1, y: shelf.y }
                    : { x: shelf.x, y: shelf.y - 1 };
            place(ground, SHELVES[(i + j) % 2], LOC_NORMAL, rotation, sw.x, sw.y);
        });
        const corner = islandOuter(sx, sy);
        place(ground, BRAZIER, LOC_FLOOR_DECORATION, 0, corner.x, corner.y);
        place(ground, BRAZIER_FLAME, LOC_NORMAL, 0, corner.x, corner.y);
    });
}

// The roots, one at each of the platform's eight corners, in the void just past it
function placeRoots(ground: Ground): void {
    const cut = CORNER_CUT;
    const corners: [x: number, y: number, rotation: number][] = [];
    for (const { sx, sy } of CORNERS) {
        const x = sx > 0 ? PLATFORM.x1 : PLATFORM.x0;
        const y = sy > 0 ? PLATFORM.y1 : PLATFORM.y0;
        // Where the diagonal face meets the straight ones: on the row past it, and the column
        corners.push([x - sx * cut, y + sy, sy > 0 ? 0 : 2]);
        corners.push([x + sx, y - sy * cut, sx > 0 ? 1 : 3]);
    }
    corners.forEach(([x, y, rotation], i) => {
        place(ground, ROOTS[i % 2], LOC_NORMAL, rotation, x, y);
    });
}

// The gates, laid along their faces: a quarter turn and the diagonal's eighth
function placeGates(ground: Ground): void {
    for (const pair of ARCHIVE_HEART.gates) {
        const c = CORNERS.find((corner) => corner.name === pair.corner)!;
        // NE and SW faces run north-west to south-east, NW and SE ones north-east to south-west
        const rotation = c.sx === c.sy ? 1 : 0;
        place(ground, GATE, LOC_DIAGONAL, rotation, pair.rim.x, pair.rim.y);
        place(ground, GATE, LOC_DIAGONAL, rotation, pair.island.x, pair.island.y);
    }
}

// The walls round the rim, on their ground
function placeWalls(ground: Ground): void {
    for (const wall of RIM_WALLS) {
        place(ground, wall.id, LOC_NORMAL, wall.rotation, wall.x, wall.y);
        const across = wall.rotation & 1 ? 11 : 3;
        const deep = wall.rotation & 1 ? 3 : 11;
        raiseGround(ground, wall.x, wall.y, wall.x + across - 1, wall.y + deep - 1, wall.raise);
    }
}

// The deck's corners over arena tiles x0..x1, y0..y1 (both ends in) raised (or sunk) so many
// tiles: what stands there stands that high. Only where nothing of the platform's floor shares a
// corner, as the floor's drawn at the deck's height under it.
function raiseGround(
    ground: Ground,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    tiles: number,
) {
    const corners = ground.sizeX + 1;
    const heights = ground.grid.levels[1].heights;
    for (let y = A + y0; y <= A + y1 + 1; y++) {
        for (let x = A + x0; x <= A + x1 + 1; x++) {
            const i = x + y * corners;
            // Not the box's edge, the deck's own height (0 over the ground there)
            if (heights[i] > 0) {
                heights[i] = Math.max(
                    1,
                    Math.min(255, heights[i] + Math.round(tiles * HEIGHT_UNITS)),
                );
            }
        }
    }
}

// The islands stand at heights of their own, with the void round them and their gates
function raiseIslands(ground: Ground): void {
    for (const { name, sx, sy } of CORNERS) {
        const r = islandRect(sx, sy);
        raiseGround(ground, r.x0 - 1, r.y0 - 1, r.x1 + 1, r.y1 + 1, ISLAND_RAISE[name]);
    }
}

const grid = (tile: Tile): Tile => ({ x: A + tile.x, y: A + tile.y });

// The platform and the bridge, one region, walked from the start; each island its own, reached
// only by its gate (a later step: for now nothing walks there)
const PLATFORM_REGION: SealRegion = {
    name: "the Archive's Heart",
    rect: {
        x0: A + PLATFORM.x0,
        y0: A + BRIDGE.y0,
        x1: A + PLATFORM.x1,
        y1: A + PLATFORM.y1,
    },
    from: grid(START),
    maxSealed: 0,
};
const ISLAND_REGIONS: SealRegion[] = CORNERS.map(({ name, sx, sy }) => {
    const r = islandRect(sx, sy);
    return {
        name: `the ${name} island`,
        rect: { x0: A + r.x0, y0: A + r.y0, x1: A + r.x1, y1: A + r.y1 },
        from: grid({ x: (r.x0 + r.x1) >> 1, y: (r.y0 + r.y1) >> 1 }),
        maxSealed: 0,
    };
});
const REGIONS = [PLATFORM_REGION, ...ISLAND_REGIONS];

// Where the game puts the player and him, and every gate's mouth, all of which must be open and
// reachable in their own region
const POINTS: MapPoint[] = [
    { name: "the start", ...grid(START), region: PLATFORM_REGION.name },
    { name: "the Heart", ...grid(ARCHIVE_HEART.middle), region: PLATFORM_REGION.name },
    ...ARCHIVE_HEART.gates.flatMap((pair, i) => [
        {
            name: `rim gate ${pair.corner}'s mouth`,
            ...grid(pair.rim.mouth),
            region: PLATFORM_REGION.name,
        },
        {
            name: `island gate ${pair.corner}'s mouth`,
            ...grid(pair.island.mouth),
            region: ISLAND_REGIONS[i].name,
        },
    ]),
];

// Counts of what the floor's made of, for the tests
export function countArchiveTiles(): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const row of ARCHIVE_HEART.ascii) {
        for (const ch of row) {
            counts[ch] = (counts[ch] ?? 0) + 1;
        }
    }
    return counts;
}

export function buildArchiveHeart(context: BuildContext): GeneratedMap {
    const ground = new Ground(SIZE, SIZE);
    for (let y = 0; y <= SIZE; y++) {
        for (let x = 0; x <= SIZE; x++) {
            ground.setHeight(x, y, FLOOR_HEIGHT);
        }
    }
    // The floor's box is the bridge over the pit; past it there's no floor at all (the void)
    const sw = grid({ x: BOX.x0, y: BOX.y0 });
    const ne = grid({ x: BOX.x1, y: BOX.y1 });
    const inBox = (x: number, y: number) => x >= sw.x && x <= ne.x && y >= sw.y && y <= ne.y;
    digFloorPit(ground, sw, ne, FLOOR_HEIGHT, PIT_HEIGHT, inBox);
    // The void in the box, and the islands' scenery, are blocked on the bridge's level; the rest
    // of the grid has no floor and is blocked
    const { flags: deck } = ground.grid.levels[1];
    const { flags } = ground.level0;
    for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
            const i = ground.tile(x, y);
            if (!inBox(x, y)) {
                flags[i] |= TILE_BLOCKED;
                continue;
            }
            const ch = charAt(x - A, y - A);
            if (ch === ARCHIVE_CHARS.void || Object.values(ARCHIVE_CHARS.scenery).includes(ch)) {
                deck[i] |= TILE_BLOCKED;
            }
        }
    }
    placeIslands(ground);
    placeRoots(ground);
    placeGates(ground);
    placeWalls(ground);
    raiseIslands(ground);
    const sealed = sealFrom(ground.grid, context.locs, REGIONS, {
        outside: "block",
        label: "Archive's Heart",
    });
    assertReachable(sealed, POINTS, "Archive's Heart");
    return {
        grid: ground.grid,
        footprint: ground.footprint,
        roadTiles: new Uint8Array(SIZE * SIZE),
        lines: [],
        buildings: [],
        landmarks: [],
        passes: [],
        walkSlope: 12,
        caves: [],
        falls: [],
        waterfalls: [],
        // The floor's box is a bridge over its pit, as the Wardens' floor is: not a road's, and
        // its void and its scenery are on the deck on purpose
        designed: [{ x0: sw.x, y0: sw.y, x1: ne.x, y1: ne.y }],
        squares: [{ x0: sw.x, y0: sw.y, x1: ne.x, y1: ne.y }],
    };
}

export const ARCHIVE_HEART_RECIPE: MapRecipe = {
    id: "ocellus",
    // Clear of the Owl's Court (82 to 84, 76 to 78), Vardhelm (84 to 88, 80 to 85) and the
    // depth test (85 to 88, 92 to 95): see CLAUDE.md's traps
    mapX: MAP_X,
    mapY: MAP_Y,
    squaresX: SQUARES,
    squaresY: SQUARES,
    margin: MARGIN,
    spawn: grid(START),
    build: (context) => buildArchiveHeart(context).grid,
    detail: buildArchiveHeart,
    regions: REGIONS,
    points: POINTS,
};
