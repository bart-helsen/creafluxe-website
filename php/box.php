<?php
// Box configurator: check the JSON the page sends and describe it in
// words for the e-mails. The admin app checks it again (src/lib/product-config.ts)
// and the generator reads the same shape (product-tools/box, --config).
// Keep the limits here in step with those two.

declare(strict_types=1);

const BOX_LIMITS = ['w' => [120, 340], 'd' => [100, 250], 'h' => [50, 150]];
// "classic" (or missing) = the box with a lid; "book" = looks like a closed hardcover book: no lid type, no feet,
// no photo window, and lidSide is the side of the spine.
const BOX_STYLES = ['classic' => 'Doos met deksel', 'book' => 'Boek'];
const BOX_SPINE_TEXT = ['left' => 'links', 'right' => 'rechts', 'back' => 'achteraan', 'front' => 'vooraan'];
// Book only: what keeps it shut (generator: BOOK_LOCK). Missing = elastic.
const BOX_LOCKS = ['elastic' => 'Elastiek rond een houten knoop', 'strap' => 'Leren riempje', 'none' => 'Geen sluiting'];
// The strap needs a cover this deep (inside size from the spine to the front edge, mm). Same as STRAP_MIN in
// assets/js/configurator-box.js.
const BOX_STRAP_MIN = 150;
const BOX_LIDS = ['lift' => 'Opliggend deksel', 'slide' => 'Schuifdeksel', 'hinge' => 'Scharnierdeksel'];
// Where a sliding lid opens to / where the hinge sits, seen from the front of the box.
const BOX_SIDES = ['front', 'back', 'left', 'right'];
const BOX_SLIDE_TEXT = ['front' => 'de voorkant', 'back' => 'de achterkant', 'left' => 'links', 'right' => 'rechts'];
const BOX_HINGE_TEXT = ['front' => 'de voorkant', 'back' => 'de achterkant', 'left' => 'de linkerkant', 'right' => 'de rechterkant'];
// How the customer's own picture is engraved: solid shapes (logo, drawing) or grey tones as fine dots (photo).
const BOX_ARTWORK_MODES = ['vector' => 'als tekening', 'photo' => 'als foto'];
const BOX_FEET = ['arch' => 'Pootjes', 'flat' => 'Vlakke onderkant'];
const BOX_BORDERS = ['vine' => 'Rank', 'hearts' => 'Hartjes', 'stars' => 'Sterren', 'dots' => 'Stippen',
    'scallop' => 'Golfrand', 'double' => 'Dubbele lijn', 'none' => 'Geen rand'];
const BOX_ORNAMENTS = ['heart' => 'Hart', 'hearts' => 'Hartjes', 'star' => 'Ster', 'none' => 'Geen'];
// Where the name and date go, and their font (generator: TEXT_POSITION, decor.FONTS; the page: FONTS). Missing = middle, standard.
const BOX_TEXT_POSITIONS = ['top' => 'Boven', 'middle' => 'Midden', 'bottom' => 'Onder'];
const BOX_FONTS = ['standard' => 'Standaard', 'montecarlo' => 'MonteCarlo', 'bebas-neue' => 'Bebas Neue',
    'dm-serif-display' => 'DM Serif Display', 'fredoka' => 'Fredoka', 'manrope' => 'Manrope',
    'playfair-display' => 'Playfair Display', 'satisfy' => 'Satisfy', 'space-mono' => 'Space Mono', 'stardos-stencil' => 'Stardos Stencil'];

function boxText(mixed $v, int $max): ?string
{
    if (!is_string($v)) return null;
    $v = trim(preg_replace('/[^\P{C}]/u', '', $v) ?? '');
    return mb_strlen($v) <= $max ? $v : null;
}

/** @return list<float>|null */
function boxFractions(mixed $v): ?array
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
function boxConfiguration(string $json): ?array
{
    $c = json_decode($json, true);
    if (!is_array($c) || ($c['product'] ?? null) !== 'box' || ($c['version'] ?? null) !== 1) return null;
    $o = $c['options'] ?? null;
    if (!is_array($o)) return null;

    $qty = $c['quantity'] ?? 1;
    if (!is_int($qty) || $qty < 1 || $qty > 50) return null;

    $inner = [];
    foreach (BOX_LIMITS as $k => [$min, $max]) {
        $v = $o['inner'][$k] ?? null;
        if ((!is_int($v) && !is_float($v)) || $v < $min || $v > $max) return null;
        $inner[$k] = $v;
    }
    $style = $o['style'] ?? 'classic';
    if (!is_string($style) || !isset(BOX_STYLES[$style])) return null;
    $book = $style === 'book';
    // The book has no lid type and no feet: whatever was sent for them is left out.
    $lid = $book ? null : ($o['lid'] ?? null);
    $feet = $book ? null : ($o['feet'] ?? null);
    $border = $o['border'] ?? null;
    $ornament = $o['ornament'] ?? null;
    if (!$book && (!is_string($lid) || !isset(BOX_LIDS[$lid]))) return null;
    if (!$book && (!is_string($feet) || !isset(BOX_FEET[$feet]))) return null;
    if (!is_string($border) || !isset(BOX_BORDERS[$border])) return null;
    if (!is_string($ornament) || !isset(BOX_ORNAMENTS[$ornament])) return null;

    // Only the sliding lid and the hinge have a side (the lift lid has none); the book has the side of its spine.
    // Missing = the usual side.
    $side = $o['lidSide'] ?? null;
    if ($book) {
        if ($side === null) $side = 'left';
        if (!is_string($side) || !in_array($side, BOX_SIDES, true)) return null;
    } elseif ($lid === 'lift') {
        if ($side !== null) return null;
    } else {
        if ($side === null) $side = $lid === 'slide' ? 'front' : 'back';
        if (!is_string($side) || !in_array($side, BOX_SIDES, true)) return null;
    }

    $dividers = boxFractions($o['dividers'] ?? []);
    $dividersY = boxFractions($o['dividersY'] ?? []);
    if ($dividers === null || $dividersY === null) return null;
    // Only a book has a lock.
    $lock = $o['lock'] ?? null;
    if ($book) {
        if ($lock === null) $lock = 'elastic';
        if (!is_string($lock) || !isset(BOX_LOCKS[$lock])) return null;
        $across = $side === 'left' || $side === 'right' ? $inner['w'] : $inner['d'];
        if ($lock === 'strap' && $across < BOX_STRAP_MIN) return null;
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

    $name = boxText($o['name'] ?? '', 40);
    $date = boxText($o['date'] ?? '', 30);
    if ($name === null || $date === null) return null;
    $position = $o['textPosition'] ?? 'middle';
    $font = $o['font'] ?? 'standard';
    if (!is_string($position) || !isset(BOX_TEXT_POSITIONS[$position])) return null;
    if (!is_string($font) || !isset(BOX_FONTS[$font])) return null;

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
        if (!is_string($mode) || !isset(BOX_ARTWORK_MODES[$mode])) return null;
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
        'textPosition' => $position,
        'font' => $font,
        'photoWindow' => $photo,
        'artwork' => $artwork,
        'artworkMode' => $mode,
        'lock' => $lock,
    ];
    if ($book) unset($options['lid'], $options['feet']);
    else unset($options['lock']);
    return [
        'product' => 'box',
        'version' => 1,
        'quantity' => $qty,
        'options' => $options,
    ];
}

/** " (schuift open naar links)" / " (scharnier aan de achterkant)", empty for the lift lid. */
function boxLidSideText(array $o): string
{
    $side = $o['lidSide'] ?? null;
    if ($side === null) return '';
    if ($o['lid'] === 'slide') return ' (schuift open naar ' . BOX_SLIDE_TEXT[$side] . ')';
    return ' (scharnier aan ' . BOX_HINGE_TEXT[$side] . ')';
}

function boxCompartments(array $fr): string
{
    if (!$fr) return 'geen';
    return (count($fr) + 1) . ' vakken';
}

/** The choices as text lines, for the e-mails. */
function boxSummary(array $c): string
{
    $o = $c['options'];
    $lines = [
        'Product: Doos',
        'Aantal: ' . $c['quantity'],
        'Model: ' . BOX_STYLES[$o['style'] ?? 'classic'],
        "Binnenmaat: {$o['inner']['w']} x {$o['inner']['d']} x {$o['inner']['h']} mm (b x d x h)",
    ];
    if (($o['style'] ?? 'classic') === 'book') {
        $lines[] = 'Rug: ' . BOX_SPINE_TEXT[$o['lidSide'] ?? 'left'] . ', stof (scharnier)';
        $lines[] = 'Sluiting: ' . BOX_LOCKS[$o['lock'] ?? 'elastic'];
    } else {
        $lines[] = 'Deksel: ' . BOX_LIDS[$o['lid']] . boxLidSideText($o);
    }
    $lines[] = 'Vakken links-rechts: ' . boxCompartments($o['dividers']);
    $lines[] = 'Vakken voor-achter: ' . boxCompartments($o['dividersY']);
    if (isset($o['feet'])) $lines[] = 'Onderkant: ' . BOX_FEET[$o['feet']];
    $lines[] = 'Rand: ' . BOX_BORDERS[$o['border']];
    $lines[] = 'Ornament: ' . BOX_ORNAMENTS[$o['ornament']];
    $lines[] = 'Naam: ' . ($o['name'] !== '' ? $o['name'] : '-');
    $lines[] = 'Datum: ' . ($o['date'] !== '' ? $o['date'] : '-');
    if ($o['name'] !== '' || $o['date'] !== '') {
        if (!$o['photoWindow']) $lines[] = 'Plaats van de tekst: ' . BOX_TEXT_POSITIONS[$o['textPosition'] ?? 'middle'];
        $lines[] = 'Lettertype: ' . BOX_FONTS[$o['font'] ?? 'standard'];
    }
    if ($o['photoWindow']) $lines[] = "Fotovenster: {$o['photoWindow']['w']} x {$o['photoWindow']['h']} mm";
    if ($o['artwork']) $lines[] = "Eigen tekening: {$o['artwork']} (in bijlage), te graveren " . BOX_ARTWORK_MODES[$o['artworkMode'] ?? 'vector'];
    return implode("\n", $lines);
}
