<?php
// Drawer organizer (ladeverdeler.html): check the JSON the page sends, describe it in words for
// the e-mails, and make the file for the generator (product-tools/drawer-organizer).
//
// The layout is a tree that cuts the drawer in strips (see assets/js/drawer/planner.js). The boxes
// the generator cuts are worked out here again from that tree, exactly like exportBoxes() in
// planner.js, so what the customer saw is what ends up in the file.
// Sizes, limits and materials come from assets/js/drawer/settings.js, the same file the page uses.

declare(strict_types=1);

const DO_MAX_BOXES = 120;
const DO_MAX_ITEMS = 60;

function doSettings(): array
{
    static $s = null;
    if ($s === null) {
        $js = (string) file_get_contents(__DIR__ . '/../assets/js/drawer/settings.js');
        $s = preg_match('~/\*JSON\*/(.*)/\*JSON\*/~s', $js, $m) ? json_decode($m[1], true) : null;
        if (!is_array($s)) throw new RuntimeException('assets/js/drawer/settings.js is unreadable');
    }
    return $s;
}

function doNumber(mixed $v, float $lo, float $hi): int|float|null
{
    return (is_int($v) || is_float($v)) && is_finite((float) $v) && $v >= $lo && $v <= $hi ? $v : null;
}

/** Text from the customer: no control characters, no line breaks, short. */
function doText(mixed $v, int $max): ?string
{
    if ($v === null) return '';
    if (!is_string($v)) return null;
    return mb_substr(trim(preg_replace('/[^\P{C}]/u', '', $v) ?? ''), 0, $max);
}

function doKind(mixed $v): ?string
{
    return is_string($v) && preg_match('/^[a-z]{2,20}$/', $v) ? $v : null;
}

/** One branch or box of the tree, rebuilt from known fields only; null when something is off. */
function doTree(mixed $n, array $c, array $items, array &$ids, int $depth = 0): ?array
{
    if (!is_array($n) || $depth > 30 || count($ids) > 400) return null;
    $id = $n['id'] ?? null;
    $w = doNumber($n['w'] ?? null, 0, 2000);
    $d = doNumber($n['d'] ?? null, 0, 2000);
    if (!is_string($id) || !preg_match('/^n\d{1,9}$/', $id) || isset($ids[$id]) || $w === null || $d === null) return null;
    $ids[$id] = true;

    if (isset($n['t'])) {                                   // strips next to (x) or behind each other (y)
        if (!in_array($n['t'], ['x', 'y'], true) || !is_array($n['k'] ?? null) || !array_is_list($n['k']) || !$n['k']) return null;
        [$main, $cross] = $n['t'] === 'x' ? ['w', 'd'] : ['d', 'w'];
        $kids = [];
        foreach ($n['k'] as $k) {
            $kid = doTree($k, $c, $items, $ids, $depth + 1);
            if ($kid === null || abs($kid[$cross] - $n[$cross]) > 1.5) return null;
            $kids[] = $kid;
        }
        if (abs(array_sum(array_column($kids, $main)) - $n[$main]) > 1.5) return null;
        return ['id' => $id, 't' => $n['t'], 'w' => $w, 'd' => $d, 'k' => $kids];
    }

    $kind = doKind($n['kind'] ?? null);
    if ($kind === null) return null;
    if ($kind === 'gap') return ['id' => $id, 'kind' => 'gap', 'w' => $w, 'd' => $d];
    $label = doText($n['label'] ?? null, 40);
    $item = $n['item'] ?? null;
    $length = doNumber($n['length'] ?? 0, 0, 600);
    if ($label === null || $length === null || ($item !== null && (!is_string($item) || !isset($items[$item])))) return null;
    // Not smaller than a box can be, and every part fits on one plate.
    if (min($w, $d) < $c['min'] - 1 || min($w, $d) > $c['short'] + 0.01 || max($w, $d) > $c['long'] + 0.01) return null;
    return ['id' => $id, 'kind' => $kind, 'label' => $label, 'item' => $item, 'length' => $length,
        'lock' => !empty($n['lock']), 'scoop' => !empty($n['scoop']), 'w' => $w, 'd' => $d];
}

/** Validated configuration (rebuilt from known fields only), or null when it is not acceptable. */
function drawerOrganizerConfiguration(string $json): ?array
{
    $in = json_decode($json, true, 100);
    if (!is_array($in) || ($in['product'] ?? null) !== 'drawer-organizer' || ($in['version'] ?? null) !== 1) return null;
    $o = $in['options'] ?? null;
    if (!is_array($o)) return null;
    $s = doSettings();

    $drawer = [];
    foreach (['w', 'd', 'h'] as $key) {
        $v = is_array($o['drawer'] ?? null) ? doNumber($o['drawer'][$key] ?? null, ...$s['limits'][$key]) : null;
        if ($v === null) return null;
        $drawer[$key] = $v;
    }
    $material = $o['material'] ?? null;
    $wanted = doNumber($o['wantedHeight'] ?? null, ...$s['limits']['height']);
    if (!is_string($material) || !isset($s['materials'][$material]) || $wanted === null) return null;
    $m = $s['materials'][$material];

    // What the customer asked for: only needed to open the layout again in the generator's own page.
    $list = $o['items'] ?? null;
    if (!is_array($list) || !array_is_list($list) || count($list) > DO_MAX_ITEMS) return null;
    $items = [];
    foreach ($list as $i) {
        $id = is_array($i) ? ($i['id'] ?? null) : null;
        if (!is_string($id) || !preg_match('/^i\d{1,4}$/', $id) || isset($items[$id])) return null;
        $item = ['id' => $id, 'kind' => doKind($i['kind'] ?? null), 'qty' => $i['qty'] ?? null, 'length' => doNumber($i['length'] ?? 0, 0, 600)];
        if ($item['kind'] === null || !is_int($item['qty']) || $item['qty'] < 0 || $item['qty'] > 40 || $item['length'] === null) return null;
        foreach (['w', 'd'] as $key) {
            if (!isset($i[$key])) continue;
            $item[$key] = doNumber($i[$key], 20, 590);
            if ($item[$key] === null) return null;
        }
        $label = doText($i['label'] ?? null, 40);
        if ($label === null) return null;
        if ($label !== '') $item['label'] = $label;
        $items[$id] = $item;
    }

    // The same sizes as context() in planner.js; a cell is a box plus the gap to the next one.
    $gap = $s['box_gap'];
    $usable = 2 * $s['plate']['margin'] + $m['KERF'];
    $c = ['long' => $s['plate']['w'] - $usable + $gap, 'short' => $s['plate']['h'] - $usable + $gap, 'min' => $s['min_inner'] + 2 * $m['T'] + $gap];
    $ids = [];
    $tree = doTree($o['tree'] ?? null, $c, $items, $ids);
    if ($tree === null || abs($tree['w'] - ($drawer['w'] - $s['drawer_play'] + $gap)) > 1.5 || abs($tree['d'] - ($drawer['d'] - $s['drawer_play'] + $gap)) > 1.5) return null;

    [$boxes, $gaps] = doBoxes($tree, $s);
    if (!$boxes || count($boxes) > DO_MAX_BOXES) return null;

    return [
        'product' => 'drawer-organizer',
        'version' => 1,
        'name' => doText($in['name'] ?? null, 60) ?? '',
        'options' => [
            'drawer' => $drawer,
            'height' => min($wanted, $drawer['h'] - $s['top_clear']),
            'material' => $material,
            'boxes' => $boxes,
            'gaps' => $gaps,
            'items' => array_values($items),
            'tree' => $tree,
            'wantedHeight' => $wanted,
            'leaveOpen' => !empty($o['leaveOpen']),
            'manual' => !empty($o['manual']),
        ],
    ];
}

/** Every box with its place in the drawer and its outside size. Same as exportBoxes() in planner.js. */
function doBoxes(array $tree, array $s): array
{
    $boxes = $gaps = $keys = [];
    $down = fn(float $v): float => floor($v * 10 + 1e-3) / 10;
    $walk = function (array $n, float $x, float $y) use (&$walk, &$boxes, &$gaps, &$keys, $down, $s): void {
        if (isset($n['t'])) {
            foreach ($n['k'] as $k) {
                $walk($k, $x, $y);
                if ($n['t'] === 'x') $x += $k['w']; else $y += $k['d'];
            }
            return;
        }
        $place = ['x' => round($x + $s['drawer_play'] / 2, 2), 'y' => round($y + $s['drawer_play'] / 2, 2),
            'w' => $down($n['w'] - $s['box_gap']), 'd' => $down($n['d'] - $s['box_gap'])];
        if ($n['kind'] === 'gap') { $gaps[] = $place; return; }
        $sig = $place['w'] . 'x' . $place['d'] . ($n['scoop'] ? 's' : '');       // boxes with the same letter are identical
        $i = $keys[$sig] ??= count($keys);
        $boxes[] = ['label' => $n['label'], 'kind' => $n['kind']] + $place
            + ['scoop' => $n['scoop'], 'length' => $n['length'], 'key' => ($i >= 26 ? chr(64 + intdiv($i, 26)) : '') . chr(65 + $i % 26)];
    };
    $walk($tree, 0, 0);
    return [$boxes, $gaps];
}

/** The choices as text lines, for the e-mails. */
function drawerOrganizerSummary(array $c): string
{
    $o = $c['options'];
    $s = doSettings();
    $m = $s['materials'][$o['material']];
    $lines = [
        'Product: Ladeverdeler',
        "Lade (binnenmaat): {$o['drawer']['w']} x {$o['drawer']['d']} x {$o['drawer']['h']} mm (b x d x h)",
        "Hoogte van de bakjes: {$o['height']} mm",
        'Bakjes (' . count($o['boxes']) . '), binnenmaten b x d:',
    ];
    $groups = [];
    foreach ($o['boxes'] as $b) {
        $w = (int) round($b['w'] - 2 * $m['T']);
        $d = (int) round($b['d'] - 2 * $m['T']);
        $line = ($b['label'] !== '' ? $b['label'] : 'Bakje') . ": $w x $d mm" . ($b['scoop'] ? ', met uitsparing' : '')
            . ($b['length'] > 0 && max($w, $d) < $b['length'] + 2 ? " (let op: het langste stuk is {$b['length']} mm)" : '');
        $groups[$line] = ($groups[$line] ?? 0) + 1;
    }
    foreach ($groups as $line => $n) $lines[] = "- $n x $line";
    if ($o['gaps']) $lines[] = 'Een deel van de lade blijft open.';
    return implode("\n", $lines);
}

/** Name of the file for the generator: lade-<customer>.json */
function drawerOrganizerFileName(string $customer): string
{
    $slug = strtolower((string) iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $customer));
    $slug = trim((string) preg_replace('/[^a-z0-9]+/', '-', $slug), '-');
    return 'lade-' . ($slug !== '' ? substr($slug, 0, 40) : 'indeling') . '.json';
}
