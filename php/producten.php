<?php
// JSON feed for the webshop (webshop.html): the Catalogus products from the admin
// app plus the hand-written ones from assets/data/producten.json.
// See php/producten-common.php.

declare(strict_types=1);

require_once __DIR__ . '/producten-common.php';

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: public, max-age=60');

echo json_encode(['ok' => true, 'products' => shop_all_products()], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
