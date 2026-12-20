<?php
// The webshop's product list, shared by php/producten.php (the feed for
// webshop.html) and php/aanvraag.php (checks the ordered product).
//
// Two sources, in this order on the page:
//   1. the Catalogus of the admin app: products that are active and switched on
//      with "Tonen in de webshop" (GET /api/public/products), with price and photo;
//   2. assets/data/producten.json: the hand-written products that are not in the
//      Catalogus yet.
// The admin feed is cached for 5 minutes in the temp folder. When the admin app is
// down the last good copy (up to a week old) is used; without any copy the webshop
// shows only the products from producten.json.

declare(strict_types=1);

require_once __DIR__ . '/materialen-common.php';

const SHOP_FEED_TTL = 300;          // seconds a fresh copy is used without asking the admin app
const SHOP_FEED_STALE_MAX = 604800; // a week: how old a copy may be when the admin app is down
const SHOP_DEFAULT_CATEGORY = 'Producten';

/** The hand-written products from assets/data/producten.json (configurators left out). */
function shop_static_products(): array
{
    $data = json_decode((string) @file_get_contents(__DIR__ . '/../assets/data/producten.json'), true);
    $out = [];
    foreach ((array) ($data['products'] ?? []) as $p) {
        if (is_array($p) && isset($p['id'], $p['name']) && empty($p['configurator'])) {
            $p['source'] = 'site';
            $out[] = $p;
        }
    }
    return $out;
}

/** Line drawing for a catalogue product without a photo, guessed from its name. */
function shop_guess_art(string $name): string
{
    $n = mb_strtolower($name);
    foreach (['sleutelhanger' => 'keyring', 'bord' => 'sign', 'puzzel' => 'puzzle', 'locomotief' => 'train', 'slee' => 'sleigh'] as $word => $art) {
        if (str_contains($n, $word)) return $art;
    }
    return 'box';
}

/** Turns one product from the admin feed into the shape webshop.js uses. */
function shop_from_catalogue(array $p): ?array
{
    $sku = (string) ($p['sku'] ?? '');
    $name = trim((string) ($p['name'] ?? ''));
    if (!preg_match('/^[A-Za-z0-9._-]{1,40}$/', $sku) || $name === '' || !is_numeric($p['price'] ?? null)) {
        return null;
    }
    $images = [];
    foreach ((array) ($p['images'] ?? []) as $path) {
        // /api/public/products/image/<id>?v=<version>  ->  local proxy
        if (preg_match('#/api/public/products/image/([A-Za-z0-9_-]{8,64})(?:\?v=(\d{1,16}))?#', (string) $path, $m)) {
            $q = 'id=' . $m[1] . '&v=' . ($m[2] ?? '0');
            $images[] = ['thumb' => "php/product-foto.php?$q&w=520", 'image' => "php/product-foto.php?$q&w=1400"];
        }
    }
    $options = [];
    foreach ((array) ($p['options'] ?? []) as $o) {
        $type = (string) ($o['type'] ?? '');
        if (!preg_match('/^[A-Z]{1,20}$/', $type)) continue;
        $values = [];
        foreach ((array) ($o['values'] ?? []) as $v) {
            $value = trim((string) ($v['value'] ?? ''));
            if ($value === '') continue;
            $values[] = ['value' => $value, 'priceDelta' => is_numeric($v['priceDelta'] ?? null) ? (float) $v['priceDelta'] : 0.0];
        }
        if ($values) $options[] = ['type' => $type, 'label' => (string) ($o['label'] ?? $type), 'values' => $values];
    }
    return [
        'id' => $sku,
        'sku' => $sku,
        'source' => 'catalogus',
        'name' => $name,
        'category' => trim((string) ($p['category'] ?? '')) ?: SHOP_DEFAULT_CATEGORY,
        'price' => round((float) $p['price'], 2),
        'text' => trim((string) ($p['description'] ?? '')),
        'image' => $images[0]['thumb'] ?? null,
        'imageLarge' => $images[0]['image'] ?? null,
        'art' => shop_guess_art($name),
        'options' => $options,
        'personalise' => ['text', 'file'],
    ];
}

/** Catalogue products from the admin app (cached), or [] when none can be had. */
function shop_catalogue_products(): array
{
    $cacheFile = materials_cache_dir() . '/products.json';
    $age = is_file($cacheFile) ? time() - (int) filemtime($cacheFile) : PHP_INT_MAX;

    $list = null;
    if ($age < SHOP_FEED_TTL) {
        $list = json_decode((string) @file_get_contents($cacheFile), true);
    }
    if (!is_array($list)) {
        [$status, $body] = materials_http_get(materials_admin_url() . '/api/public/products');
        $data = $status === 200 ? json_decode($body, true) : null;
        if (is_array($data) && ($data['ok'] ?? false) === true && is_array($data['products'] ?? null)) {
            $list = array_values(array_filter(array_map(
                fn($p) => is_array($p) ? shop_from_catalogue($p) : null,
                $data['products']
            )));
            @file_put_contents($cacheFile, json_encode($list, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), LOCK_EX);
        } elseif ($age < SHOP_FEED_STALE_MAX) {
            $list = json_decode((string) @file_get_contents($cacheFile), true);
        }
    }
    return is_array($list) ? $list : [];
}

/** All webshop products: the Catalogus first, then producten.json. */
function shop_all_products(): array
{
    $out = shop_catalogue_products();
    $ids = array_column($out, 'id');
    foreach (shop_static_products() as $p) {
        if (!in_array((string) $p['id'], $ids, true)) $out[] = $p;
    }
    return $out;
}

/** All webshop products by id (for checking an order). */
function shop_products_by_id(): array
{
    $out = [];
    foreach (shop_all_products() as $p) $out[(string) $p['id']] = $p;
    return $out;
}
