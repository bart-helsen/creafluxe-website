<?php
// Memory box configurator: check the JSON the page sends and describe it in
// words for the e-mails. The admin app checks it again (src/lib/product-config.ts)
// and the generator reads the same shape (product-tools/memory-box, --config).
// Keep the limits here in step with those two.

declare(strict_types=1);

const MB_LIMITS = ['w' => [120, 340], 'd' => [100, 250], 'h' => [50, 150]];
// "classic" (or missing) = the box with a lid; "book" = looks like a closed hardcover book: no lid type, no feet,
// no photo window, and lidSide is the side of the spine.
const MB_STYLES = ['classic' => 'Doos met deksel', 'book' => 'Boek'];
const MB_SPINE_TEXT = ['left' => 'links', 'right' => 'rechts', 'back' => 'achteraan', 'front' => 'vooraan'];
// Book only: what keeps it shut (generator: BOOK_LOCK). Missing = snap. The page does not offer the magnets.
const MB_LOCKS = ['snap' => 'Klikslot', 'elastic' => 'Elastiek', 'ribbon' => 'Lint', 'strap' => 'Leren riempje',
    'magnets' => 'Verborgen magneetjes', 'none' => 'Geen sluiting'];
// Snap catch, ribbon and strap sit at the front edge of the book (opposite the spine): a divider parallel to it must
// keep this far from the inside of that wall (mm, to its middle). Same as LOCK_FORE_CLEAR in the page and the admin.
const MB_LOCK_FORE_CLEAR = ['snap' => 30.0, 'ribbon' => 24.0, 'strap' => 24.0];
// The book's cover must fit on the plate (see mbBookCut). Same numbers as
// product-tools/memory-box/generator/config.py (T, SHEET_*, FIT, TAB_*, SEAM_DOVETAIL, BOOK_*) and BOOK_PLATE / BOOK_* in
// assets/js/configurator-memory-box.js: change them together.
const MB_BOOK = ['t' => 5.0, 'square' => 3.0, 'bend_r' => 12.0, 'spine_gap' => 2.0,
    'sheet_w' => 600.0, 'sheet_h' => 300.0, 'margin' => 2.0, 'fit' => 0.1, 'tab_w' => 14.0, 'tab_pitch' => 40.0,
    'dovetail_depth' => 8.0];
const MB_LIDS = ['lift' => 'Opliggend deksel', 'slide' => 'Schuifdeksel', 'hinge' => 'Scharnierdeksel'];
// Where a sliding lid opens to / where the hinge sits, seen from the front of the box.
const MB_SIDES = ['front', 'back', 'left', 'right'];
const MB_SLIDE_TEXT = ['front' => 'de voorkant', 'back' => 'de achterkant', 'left' => 'links', 'right' => 'rechts'];
const MB_HINGE_TEXT = ['front' => 'de voorkant', 'back' => 'de achterkant', 'left' => 'de linkerkant', 'right' => 'de rechterkant'];
// How the customer's own picture is engraved: solid shapes (logo, drawing) or grey tones as fine dots (photo).
const MB_ARTWORK_MODES = ['vector' => 'als tekening', 'photo' => 'als foto'];
const MB_FEET = ['arch' => 'Pootjes', 'flat' => 'Vlakke onderkant'];
const MB_BORDERS = ['vine' => 'Rank', 'hearts' => 'Hartjes', 'stars' => 'Sterren', 'dots' => 'Stippen',
    'scallop' => 'Golfrand', 'double' => 'Dubbele lijn', 'none' => 'Geen rand'];
const MB_ORNAMENTS = ['heart' => 'Hart', 'hearts' => 'Hartjes', 'star' => 'Ster', 'none' => 'Geen'];

/** Python's round(): halves go to the even number (the generator's tab_spans uses it). */
function mbPyRound(float $x): int
{
    return (int) round($x, 0, PHP_ROUND_HALF_EVEN);
}

/** @return list<array{float, float}> tabs along an edge of length $l (generator: geometry.tab_spans) */
function mbTabSpans(float $l): array
{
    $b = MB_BOOK;
    $n = max(1, mbPyRound($l / $b['tab_pitch']));
    $w = min($b['tab_w'], 0.6 * $l / $n);
    $out = [];
    for ($i = 0; $i < $n; $i++) $out[] = [($i + 0.5) * $l / $n - $w / 2, ($i + 0.5) * $l / $n + $w / 2];
    return $out;
}

/**
 * How the cover of a book is cut (generator: bookbox.py, build_base / _seam): 'one' = back cover, spine and front
 * cover in one piece; 'two' = the back cover in two pieces joined under the box; null = it does not fit on the plate.
 * Same as bookCut() in assets/js/configurator-memory-box.js (a little stricter than the generator near the limits).
 * @param list<float> $dividers  @param list<float> $dividersY  fractions as the customer chose them
 */
function mbBookCut(array $inner, string $side, array $dividers, array $dividersY): ?string
{
    $b = MB_BOOK;
    $t = $b['t'];
    $f = $b['fit'];
    $sq = $b['square'];
    $h = $b['dovetail_depth'];
    $m = 1.5;
    $flip = fn(array $fr) => array_map(fn($v) => 1 - $v, $fr);
    // the generator builds the book with the spine at the back, then turns it (left = 1 quarter turn, ...)
    $turns = ['back' => 0, 'left' => 1, 'front' => 2, 'right' => 3][$side];
    $xs = [$dividers, $dividersY, $flip($dividers), $flip($dividersY)][$turns];
    $ys = [$dividersY, $flip($dividers), $flip($dividersY), $dividers][$turns];
    $sideways = $turns % 2 === 1;
    $w = $sideways ? $inner['d'] : $inner['w'];
    $d = $sideways ? $inner['w'] : $inner['d'];
    $wo = $w + 2 * $t;
    $do = $d + 2 * $t;
    $bend = M_PI / 2 * ($b['bend_r'] + $t / 2);
    $lx = $wo + 2 * $sq;
    $lb = $do + $b['spine_gap'] + $sq;
    $q = 2 * $lb + 2 * $bend + $inner['h'] - 2 * $b['bend_r'];
    $uw = $b['sheet_w'] - 2 * $b['margin'] - 1;
    $uh = $b['sheet_h'] - 2 * $b['margin'] - 1;
    if (($lx <= $uw && $q <= $uh) || ($lx <= $uh && $q <= $uw)) return 'one';
    $room = $lx <= $uh ? $uw : ($lx <= $uw ? $uh : 0.0);
    if (!$room) return null;
    $sp = mbTabSpans($do - 2 * $t);
    $lo = $q - $sq - $room;
    $hi = $room - $sq - $h;
    if (count($sp) > 1) {
        $lo = max($lo, $t + $sp[0][1]);
        $hi = min($hi, $t + $sp[count($sp) - 1][0]);
    }
    // the seam may not cross a slot, its dovetails not a slot of the front / back wall or of a divider
    $blocked = [[-$f / 2 - $m - $h, $t + $f / 2 + $m], [$do - $t - $f / 2 - $m - $h, $do + $f / 2 + $m]];
    foreach ($sp as [$s0, $s1]) $blocked[] = [$t + $s0 - $f / 2 - $m - ($xs ? $h : 0), $t + $s1 + $f / 2 + $m];
    foreach ($ys as $fr) {
        $y = $t + $fr * $d;
        $blocked[] = [$y - ($t + $f) / 2 - $m - $h, $y + ($t + $f) / 2 + $m];
    }
    for ($k = 0; $lo + $k * 0.25 <= $hi + 1e-9; $k++) {
        $y = $lo + $k * 0.25;
        $free = true;
        foreach ($blocked as [$a, $z]) if ($a < $y && $y < $z) { $free = false; break; }
        if ($free) return 'two';
    }
    return null;
}

/** Book: distance (mm) from the inside of the wall opposite the spine to the nearest divider parallel to it. */
function mbForeEdgeClear(array $inner, string $side, array $dividers, array $dividersY): float
{
    $across = $side === 'left' || $side === 'right';
    $far = $side === 'left' || $side === 'front';       // the front edge is on the right / at the back
    $clear = INF;
    foreach ($across ? $dividers : $dividersY as $f) {
        $clear = min($clear, ($far ? 1 - $f : $f) * ($across ? $inner['w'] : $inner['d']));
    }
    return $clear;
}

function mbText(mixed $v, int $max): ?string
{
    if (!is_string($v)) return null;
    $v = trim(preg_replace('/[^\P{C}]/u', '', $v) ?? '');
    return mb_strlen($v) <= $max ? $v : null;
}

/** @return list<float>|null */
function mbFractions(mixed $v): ?array
{
    if (!is_array($v) || count($v) > 3) return null;
    $out = [];
    foreach ($v as $f) {
        if (!is_int($f) && !is_float($f)) return null;
        if ($f <= 0 || $f >= 1) return null;
        $out[] = (float) $f;
    }
    sort($out);
    return $out;
}

/** Validated configuration (rebuilt from known fields only), or null when it is not acceptable. */
function memoryBoxConfiguration(string $json): ?array
{
    $c = json_decode($json, true);
    if (!is_array($c) || ($c['product'] ?? null) !== 'memory-box' || ($c['version'] ?? null) !== 1) return null;
    $o = $c['options'] ?? null;
    if (!is_array($o)) return null;

    $qty = $c['quantity'] ?? 1;
    if (!is_int($qty) || $qty < 1 || $qty > 50) return null;

    $inner = [];
    foreach (MB_LIMITS as $k => [$min, $max]) {
        $v = $o['inner'][$k] ?? null;
        if ((!is_int($v) && !is_float($v)) || $v < $min || $v > $max) return null;
        $inner[$k] = $v;
    }
    $style = $o['style'] ?? 'classic';
    if (!is_string($style) || !isset(MB_STYLES[$style])) return null;
    $book = $style === 'book';
    // The book has no lid type and no feet: whatever was sent for them is left out.
    $lid = $book ? null : ($o['lid'] ?? null);
    $feet = $book ? null : ($o['feet'] ?? null);
    $border = $o['border'] ?? null;
    $ornament = $o['ornament'] ?? null;
    if (!$book && (!is_string($lid) || !isset(MB_LIDS[$lid]))) return null;
    if (!$book && (!is_string($feet) || !isset(MB_FEET[$feet]))) return null;
    if (!is_string($border) || !isset(MB_BORDERS[$border])) return null;
    if (!is_string($ornament) || !isset(MB_ORNAMENTS[$ornament])) return null;

    // Only the sliding lid and the hinge have a side (the lift lid has none); the book has the side of its spine.
    // Missing = the usual side.
    $side = $o['lidSide'] ?? null;
    if ($book) {
        if ($side === null) $side = 'left';
        if (!is_string($side) || !in_array($side, MB_SIDES, true)) return null;
    } elseif ($lid === 'lift') {
        if ($side !== null) return null;
    } else {
        if ($side === null) $side = $lid === 'slide' ? 'front' : 'back';
        if (!is_string($side) || !in_array($side, MB_SIDES, true)) return null;
    }

    $dividers = mbFractions($o['dividers'] ?? []);
    $dividersY = mbFractions($o['dividersY'] ?? []);
    if ($dividers === null || $dividersY === null) return null;
    if ($book && mbBookCut($inner, $side, $dividers, $dividersY) === null) return null;
    // Only a book has a lock.
    $lock = $o['lock'] ?? null;
    if ($book) {
        if ($lock === null) $lock = 'snap';
        if (!is_string($lock) || !isset(MB_LOCKS[$lock])) return null;
        if (isset(MB_LOCK_FORE_CLEAR[$lock])
            && mbForeEdgeClear($inner, $side, $dividers, $dividersY) < MB_LOCK_FORE_CLEAR[$lock]) return null;
    } elseif ($lock !== null) {
        return null;
    }
    // Compartments of at least 15 mm, like the generator. A sliding lid has 2 x 3 mm liners inside the two walls
    // next to the open side: the side walls (open to the front / back) or the front and back walls (left / right).
    $linersW = $lid === 'slide' && ($side === 'front' || $side === 'back');
    $linersD = $lid === 'slide' && ($side === 'left' || $side === 'right');
    foreach ([[$dividers, $linersW ? $inner['w'] - 6 : $inner['w']], [$dividersY, $linersD ? $inner['d'] - 6 : $inner['d']]] as [$fr, $size]) {
        $edges = array_merge([0], array_map(fn($f) => $f * $size, $fr), [$size]);
        for ($i = 1; $i < count($edges); $i++) {
            if ($edges[$i] - $edges[$i - 1] - 3 < 15) return null;
        }
    }

    $name = mbText($o['name'] ?? '', 40);
    $date = mbText($o['date'] ?? '', 30);
    if ($name === null || $date === null) return null;

    $photo = null;
    if (!empty($o['photoWindow'])) {
        $pw = $o['photoWindow']['w'] ?? null;
        $ph = $o['photoWindow']['h'] ?? null;
        if ((!is_int($pw) && !is_float($pw)) || (!is_int($ph) && !is_float($ph))) return null;
        // Room around the window for the border and the name (same margins as the page).
        if ($book || $lid !== 'lift' || $pw <= 0 || $ph <= 0 || $pw > $inner['w'] - 30 || $ph > $inner['d'] - 63) return null;
        $photo = ['w' => $pw, 'h' => $ph];
    }
    // The real file name is filled in from the upload; here only "wants artwork".
    $artwork = !empty($o['artwork']) ? 'pending' : null;
    if ($photo !== null && $artwork !== null) return null;
    // Without artwork there is no engraving mode; with artwork the usual one is a drawing.
    $mode = $o['artworkMode'] ?? null;
    if ($artwork === null) {
        if ($mode !== null) return null;
    } else {
        if ($mode === null) $mode = 'vector';
        if (!is_string($mode) || !isset(MB_ARTWORK_MODES[$mode])) return null;
    }

    $options = [
        'style' => $style,
        'lid' => $lid,
        'lidSide' => $lid === 'lift' ? null : $side,
        'inner' => $inner,
        'dividers' => $dividers,
        'dividersY' => $dividersY,
        'feet' => $feet,
        'border' => $border,
        'ornament' => $ornament,
        'name' => $name,
        'date' => $date,
        'photoWindow' => $photo,
        'artwork' => $artwork,
        'artworkMode' => $mode,
        'lock' => $lock,
    ];
    if ($book) unset($options['lid'], $options['feet']);
    else unset($options['lock']);
    return [
        'product' => 'memory-box',
        'version' => 1,
        'quantity' => $qty,
        'options' => $options,
    ];
}

/** " (schuift open naar links)" / " (scharnier aan de achterkant)", empty for the lift lid. */
function mbLidSideText(array $o): string
{
    $side = $o['lidSide'] ?? null;
    if ($side === null) return '';
    if ($o['lid'] === 'slide') return ' (schuift open naar ' . MB_SLIDE_TEXT[$side] . ')';
    return ' (scharnier aan ' . MB_HINGE_TEXT[$side] . ')';
}

function mbCompartments(array $fr): string
{
    if (!$fr) return 'geen';
    return (count($fr) + 1) . ' vakken';
}

/** The choices as text lines, for the e-mails. */
function memoryBoxSummary(array $c): string
{
    $o = $c['options'];
    $lines = [
        'Product: Herinneringsdoos',
        'Aantal: ' . $c['quantity'],
        'Model: ' . MB_STYLES[$o['style'] ?? 'classic'],
        "Binnenmaat: {$o['inner']['w']} x {$o['inner']['d']} x {$o['inner']['h']} mm (b x d x h)",
    ];
    if (($o['style'] ?? 'classic') === 'book') {
        $lines[] = 'Rug: ' . MB_SPINE_TEXT[$o['lidSide'] ?? 'left'];
        $cut = mbBookCut($o['inner'], $o['lidSide'] ?? 'left', $o['dividers'], $o['dividersY']);
        $lines[] = 'Kaft: ' . ($cut === 'one' ? 'uit één stuk' : 'achterplat in twee delen (zwaluwstaarten onder de doos)');
        $lines[] = 'Sluiting: ' . MB_LOCKS[$o['lock'] ?? 'snap'];
    } else {
        $lines[] = 'Deksel: ' . MB_LIDS[$o['lid']] . mbLidSideText($o);
    }
    $lines[] = 'Vakken links-rechts: ' . mbCompartments($o['dividers']);
    $lines[] = 'Vakken voor-achter: ' . mbCompartments($o['dividersY']);
    if (isset($o['feet'])) $lines[] = 'Onderkant: ' . MB_FEET[$o['feet']];
    $lines[] = 'Rand: ' . MB_BORDERS[$o['border']];
    $lines[] = 'Ornament: ' . MB_ORNAMENTS[$o['ornament']];
    $lines[] = 'Naam: ' . ($o['name'] !== '' ? $o['name'] : '-');
    $lines[] = 'Datum: ' . ($o['date'] !== '' ? $o['date'] : '-');
    if ($o['photoWindow']) $lines[] = "Fotovenster: {$o['photoWindow']['w']} x {$o['photoWindow']['h']} mm";
    if ($o['artwork']) $lines[] = "Eigen tekening: {$o['artwork']} (in bijlage), te graveren " . MB_ARTWORK_MODES[$o['artworkMode'] ?? 'vector'];
    return implode("\n", $lines);
}
