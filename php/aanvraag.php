<?php
// Handler for every request form on the site:
//   - Atelier (atelier.html): an idea in five steps (what, size, design, timing, contact),
//     with files, an optional realisation as example and an optional delivery address.
//   - Webshop (webshop.html): an existing product with the customer's text and file.
//   - Configurators (doos.html, organizer-wand.html, ladeverdeler.html): "product" and a
//     "configuration" JSON; see box.php, organizing-wall.php and drawer-organizer.php.
//
// 1. Validates the form and blocks obvious spam (honeypot, too-fast submit,
//    same-origin check, simple per-IP rate limit).
// 2. Posts the request to the admin app as a CUSTOM intake
//    (POST /api/orders/intake, see administration/docs/04 + 08), when intake_key is set.
// 3. Always e-mails the request to offerte@creafluxe.be with the customer's files and
//    an aanvraag.json that holds the same request in a fixed shape, so the admin
//    app can pick it up from that mailbox and nothing is lost when the admin app is
//    unreachable ("belt and braces", doc 08).
// 4. Sends the customer a short confirmation.
//
// Answers JSON when the browser asks for it (fetch), otherwise redirects to
// bedankt.html or back to the form, so it also works without JavaScript.

declare(strict_types=1);

require_once __DIR__ . '/box.php';
require_once __DIR__ . '/organizing-wall.php';
require_once __DIR__ . '/drawer-organizer.php';
require_once __DIR__ . '/producten-common.php';

// Settings come from private/config.php (EasyHost) or, when that file is
// absent, from environment variables (Railway test site).
$configFile = __DIR__ . '/../private/config.php';
$config = is_file($configFile) ? require $configFile : [
    'intake_url' => getenv('INTAKE_URL') ?: 'https://admin.creafluxe.be/api/orders/intake',
    'intake_key' => getenv('INTAKE_KEY') ?: '',
    'notify_to' => getenv('NOTIFY_TO') ?: 'offerte@creafluxe.be',
    'mail_from' => getenv('MAIL_FROM') ?: 'noreply@creafluxe.be',
    'allowed_origins' => array_filter(array_map('trim', explode(',', getenv('ALLOWED_ORIGINS') ?: 'https://test.creafluxe.be'))),
];

const MAX_FILES = 5;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_TOTAL_BYTES = 15 * 1024 * 1024;   // together; larger mails are refused by mail servers
const ALLOWED_EXT = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'pdf', 'svg', 'dxf', 'dwg', 'ai', 'eps'];
// Choices of the atelier form (src/pages/atelier.html); the keys are what the form sends.
const START_LABELS = [
    'like' => 'Iets zoals een realisatie',
    'gift' => 'Een cadeau',
    'business' => 'Voor mijn zaak of vereniging',
    'fit' => 'Iets dat ergens in moet passen',
    'design' => 'Mijn eigen ontwerp',
    'unsure' => 'Ik weet het nog niet goed',
];
const BUDGET_LABELS = [
    '0-25' => 'tot EUR 25',
    '25-50' => 'EUR 25 tot 50',
    '50-100' => 'EUR 50 tot 100',
    '100-250' => 'EUR 100 tot 250',
    '250+' => 'meer dan EUR 250',
];
// Where a failed request without JavaScript goes back to.
const RETURN_PAGES = [
    'atelier' => 'atelier.html?fout=1#aanvraag',
    'webshop' => 'webshop.html?fout=1',
    'box' => 'doos.html?fout=1',
    'organizing-wall' => 'organizer-wand.html?fout=1',
    'drawer-organizer' => 'ladeverdeler.html?fout=1',
];

$wantsJson = str_contains($_SERVER['HTTP_ACCEPT'] ?? '', 'application/json');

function respond(bool $ok, string $error = '', int $status = 200): never
{
    global $wantsJson;
    if ($wantsJson) {
        http_response_code($status);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode($ok ? ['ok' => true] : ['ok' => false, 'error' => $error], JSON_UNESCAPED_UNICODE);
    } else {
        global $returnPage;
        header('Location: ../' . ($ok ? 'bedankt.html' : $returnPage), true, 303);
    }
    exit;
}

function field(string $key, int $max): string
{
    $v = trim((string) ($_POST[$key] ?? ''));
    // Drop control characters (keeps newlines and tabs), cap the length.
    $v = preg_replace('/[^\P{C}\n\t]/u', '', $v) ?? '';
    return mb_substr($v, 0, $max);
}

/** The realisation a visitor chose as example, or null (assets/data/realisaties.json). */
function realisation(string $id): ?array
{
    $data = json_decode((string) @file_get_contents(__DIR__ . '/../assets/data/realisaties.json'), true);
    foreach ($data['realisaties'] ?? [] as $r) {
        if (($r['id'] ?? '') === $id && !empty($r['show'])) return ['id' => $r['id'], 'name' => $r['name']];
    }
    return null;
}

/** Euro amount as on the site: 9,95 or 35. */
function euro(float $v): string
{
    return str_replace(',00', '', number_format($v, 2, ',', '.'));
}

// Which form this is: a configurator sends "product", the others send "kind".
$product = field('product', 40);
$kind = $product !== '' ? 'configurator' : (field('kind', 20) === 'webshop' ? 'webshop' : 'atelier');
$returnPage = RETURN_PAGES[$kind === 'configurator' ? $product : $kind] ?? RETURN_PAGES['atelier'];

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    respond(false, 'Ongeldige aanvraag.', 405);
}
// More than post_max_size (see .user.ini): PHP then drops the whole form.
if (!$_POST && (int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > 0) {
    respond(false, 'Je bestanden zijn samen te groot. Stuur er minder mee, of mail ze naar ' . $config['notify_to'] . '.', 413);
}

// --- Spam and abuse checks ---------------------------------------------------

// Same-origin: browsers send Origin on POST; reject other sites posting here.
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if ($origin !== '' && !in_array($origin, $config['allowed_origins'], true)) {
    respond(false, 'Ongeldige aanvraag.', 403);
}

// Honeypot filled in, or the form was sent within 3 seconds of loading: a bot.
// Pretend it worked so the bot learns nothing.
$started = (int) ($_POST['started'] ?? 0);
if (field('website', 200) !== '' || ($started > 0 && time() - $started < 3)) {
    respond(true);
}

// Rate limit: at most 5 requests per IP per hour, tracked in a temp file.
// Behind Cloudflare REMOTE_ADDR is Cloudflare's address, shared by many visitors.
$ip = filter_var($_SERVER['HTTP_CF_CONNECTING_IP'] ?? '', FILTER_VALIDATE_IP) ?: ($_SERVER['REMOTE_ADDR'] ?? 'unknown');
$rateFile = sys_get_temp_dir() . '/creafluxe-rate-' . hash('sha256', $ip);
$hits = array_filter(
    is_file($rateFile) ? (array) json_decode((string) file_get_contents($rateFile), true) : [],
    fn($t) => is_int($t) && $t > time() - 3600
);
if (count($hits) >= 5) {
    respond(false, 'Je hebt al enkele aanvragen verstuurd. Probeer het later opnieuw of mail naar ' . $config['notify_to'] . '.', 429);
}
$hits[] = time();
@file_put_contents($rateFile, json_encode(array_values($hits)), LOCK_EX);

// --- Validate ----------------------------------------------------------------

$name      = field('name', 120);
$email     = field('email', 200);
$phone     = field('phone', 40);
$technique = field('technique', 40);
$material  = field('material', 120);
$brief     = field('brief', 4000);

// A configurator page sends its choices as JSON.
$configuration = null;
if ($kind === 'configurator') {
    $json = (string) ($_POST['configuration'] ?? '');
    $configuration = match ($product) {
        'box' => boxConfiguration($json),
        'organizing-wall' => organizingWallConfiguration($json),
        'drawer-organizer' => drawerOrganizerConfiguration($json),
        default => null,
    };
    if ($configuration === null) respond(false, 'Je keuzes konden niet worden gelezen. Herlaad de pagina en probeer opnieuw.', 422);
}

// A webshop request names a product from the Catalogus (admin app) or from
// assets/data/producten.json; see php/producten-common.php.
$shopItem = null;
$shopQty = 1;
$shopText = '';
$shopOptions = [];   // [['label' => 'Maat', 'value' => '5 cm', 'priceDelta' => 2.0], ...]
$shopUnitPrice = null;
if ($kind === 'webshop') {
    $shopItem = shop_products_by_id()[field('product_id', 60)] ?? null;
    if ($shopItem === null) respond(false, 'Dit product werd niet gevonden. Herlaad de pagina en probeer opnieuw.', 422);
    $shopQty = max(1, min(50, (int) ($_POST['quantity'] ?? 1)));
    $shopText = field('personal_text', 300);
    // Every option of a Catalogus product needs one of its own values.
    $posted = is_array($_POST['options'] ?? null) ? $_POST['options'] : [];
    foreach ((array) ($shopItem['options'] ?? []) as $opt) {
        $chosen = trim((string) ($posted[$opt['type']] ?? ''));
        $hit = null;
        foreach ($opt['values'] as $v) {
            if ($v['value'] === $chosen) $hit = $v;
        }
        if ($hit === null) respond(false, 'Kies een ' . mb_strtolower($opt['label']) . '.', 422);
        $shopOptions[] = ['label' => $opt['label'], 'value' => $hit['value'], 'priceDelta' => (float) $hit['priceDelta']];
    }
    if (isset($shopItem['price']) && is_numeric($shopItem['price'])) {
        $shopUnitPrice = (float) $shopItem['price'] + array_sum(array_column($shopOptions, 'priceDelta'));
    }
}

// The atelier form asks for the details an offer needs. All of them are optional here:
// the visitor may not know them yet, and an unknown choice is left out.
$details = null;
if ($kind === 'atelier') {
    $start = field('start', 20);
    $budget = field('budget', 20);
    $neededBy = field('needed_by', 10);
    $date = DateTimeImmutable::createFromFormat('!Y-m-d', $neededBy, new DateTimeZone('Europe/Brussels'));
    if ($date === false || $date->format('Y-m-d') !== $neededBy) {
        $neededBy = '';
    } elseif ($date < new DateTimeImmutable('today', new DateTimeZone('Europe/Brussels'))) {
        respond(false, 'Kies een datum die nog moet komen, of laat de datum leeg.', 422);
    }
    $details = [
        'start' => isset(START_LABELS[$start]) ? $start : null,
        'example' => $start === 'like' ? realisation(field('example', 60)) : null,
        'size' => field('size', 160) ?: null,
        'quantity' => max(1, min(10000, (int) ($_POST['quantity'] ?? 1))),
        'personalText' => field('personal_text', 300) ?: null,
        'neededBy' => $neededBy ?: null,
        'budget' => isset(BUDGET_LABELS[$budget]) ? $budget : null,
    ];
}

// Delivery: an address is only needed when the customer asks for delivery.
$delivery = null;
if (($_POST['delivery'] ?? '') === '1') {
    $delivery = [
        'street' => field('street', 160),
        'postcode' => field('postcode', 12),
        'city' => field('city', 80),
        'country' => field('country', 60) ?: 'België',
        'notes' => field('delivery_notes', 300),
    ];
    if ($delivery['street'] === '' || $delivery['postcode'] === '' || $delivery['city'] === '') {
        respond(false, 'Vul het adres volledig in, of vink opsturen uit.', 422);
    }
}

if ($name === '') respond(false, 'Vul je naam in.', 422);
if (!filter_var($email, FILTER_VALIDATE_EMAIL)) respond(false, 'Vul een geldig e-mailadres in.', 422);
if ($kind === 'atelier' && mb_strlen($brief) < 10) respond(false, 'Beschrijf je idee in minstens een paar woorden.', 422);
if (($_POST['privacy'] ?? '') !== '1') respond(false, 'Vink aan dat je akkoord gaat met de privacyverklaring.', 422);
if (!in_array($technique, ['Weet ik nog niet', 'Snijden', 'Graveren', 'Snijden en graveren'], true)) {
    $technique = 'Weet ik nog niet';
}

// Uploaded files: check count, size and extension; keep them in PHP's temp dir.
$files = [];
if (!empty($_FILES['files']['name'][0])) {
    $count = count($_FILES['files']['name']);
    if ($count > MAX_FILES) respond(false, 'Je kunt maximaal ' . MAX_FILES . ' bestanden meesturen.', 422);
    if (array_sum($_FILES['files']['size']) > MAX_TOTAL_BYTES) {
        respond(false, 'Je bestanden zijn samen groter dan 15 MB. Stuur er minder mee, of mail de rest naar ' . $config['notify_to'] . '.', 422);
    }
    for ($i = 0; $i < $count; $i++) {
        $err = $_FILES['files']['error'][$i];
        if ($err === UPLOAD_ERR_NO_FILE) continue;
        $orig = basename((string) $_FILES['files']['name'][$i]);
        if ($err === UPLOAD_ERR_INI_SIZE || $err === UPLOAD_ERR_FORM_SIZE || $_FILES['files']['size'][$i] > MAX_FILE_BYTES) {
            respond(false, "\u{201C}$orig\u{201D} is groter dan 10 MB.", 422);
        }
        if ($err !== UPLOAD_ERR_OK || !is_uploaded_file($_FILES['files']['tmp_name'][$i])) {
            respond(false, "\u{201C}$orig\u{201D} kon niet worden opgeladen. Probeer het opnieuw.", 422);
        }
        $ext = strtolower(pathinfo($orig, PATHINFO_EXTENSION));
        if (!in_array($ext, ALLOWED_EXT, true)) {
            respond(false, "\u{201C}$orig\u{201D} is geen ondersteund bestandstype. Gebruik een foto, PDF, SVG, DXF, DWG, AI of EPS.", 422);
        }
        $files[] = [
            'name' => preg_replace('/[^A-Za-z0-9._-]+/', '_', $orig),
            'path' => $_FILES['files']['tmp_name'][$i],
            'mime' => mime_content_type($_FILES['files']['tmp_name'][$i]) ?: 'application/octet-stream',
        ];
    }
}

// The box only sends a file when the customer chose their own artwork.
if ($configuration !== null && $product !== 'box') {
    $files = [];
} elseif ($configuration !== null) {
    if ($configuration['options']['artwork'] !== null) {
        if (!$files) respond(false, 'Kies het bestand met je tekening, of kies een versiering.', 422);
        $configuration['options']['artwork'] = $files[0]['name'];
    } elseif ($files) {
        $files = [];
    }
}

// --- Build the request text ----------------------------------------------------

$fileList = $files ? implode(', ', array_column($files, 'name')) : 'geen';
$deliveryText = $delivery === null ? 'Levering: ophalen in Houtvenne'
    : "Levering: opsturen\n{$delivery['street']}\n{$delivery['postcode']} {$delivery['city']}\n{$delivery['country']}"
        . ($delivery['notes'] !== '' ? "\nOpmerking: {$delivery['notes']}" : '');
$subjectPrefix = 'Nieuwe aanvraag: ';
// Only the box has a shape the admin app knows (its schema is strict).
$intakeConfiguration = null;

if ($product === 'box') {
    // The admin app lists the choices itself; the brief only carries the remarks.
    $designBrief = $brief !== '' ? "Opmerkingen: $brief" : '';
    $summary = boxSummary($configuration) . ($designBrief !== '' ? "\n\n$designBrief" : '');
    $subjectPrefix = 'Nieuwe aanvraag doos: ';
    $intakeConfiguration = $configuration;
} elseif ($product === 'organizing-wall') {
    $summary = organizingWallSummary($configuration) . ($brief !== '' ? "\n\nOpmerkingen: $brief" : '');
    $designBrief = $summary;
    $subjectPrefix = 'Nieuwe aanvraag organizer-wand: ';
} elseif ($product === 'drawer-organizer') {
    $summary = drawerOrganizerSummary($configuration) . ($brief !== '' ? "\n\nOpmerkingen: $brief" : '');
    $designBrief = $summary;
    $subjectPrefix = 'Nieuwe aanvraag ladeverdeler: ';
} elseif ($kind === 'webshop') {
    $optionText = '';
    foreach ($shopOptions as $o) {
        $optionText .= "\n{$o['label']}: {$o['value']}" . ($o['priceDelta'] != 0 ? ' (+ EUR ' . euro($o['priceDelta']) . ')' : '');
    }
    $source = ($shopItem['source'] ?? '') === 'catalogus' ? "SKU {$shopItem['sku']}" : "webshop, {$shopItem['id']}";
    $summary = "Product: {$shopItem['name']} ($source)\nAantal: $shopQty"
        . $optionText
        . ($shopUnitPrice !== null
            ? "\nPrijs op de website: EUR " . euro($shopUnitPrice) . ' per stuk incl. btw, samen EUR ' . euro($shopUnitPrice * $shopQty)
            : "\nPrijs: op aanvraag")
        . "\nTekst voor de personalisatie: " . ($shopText !== '' ? $shopText : '-')
        . "\nBijlagen: $fileList"
        . ($brief !== '' ? "\n\nOpmerkingen: $brief" : '')
        . "\n\n$deliveryText";
    $designBrief = $summary;
    $subjectPrefix = 'Nieuwe webshop-aanvraag: ';
} else {
    $wanted = $details['example'] !== null ? "Zoals: {$details['example']['name']}"
        : ($details['start'] !== null ? 'Wat: ' . START_LABELS[$details['start']] : '');
    $designBrief = ($wanted !== '' ? "$wanted\n\n" : '') . $brief
        . "\n\nAfmetingen: " . ($details['size'] ?? 'nog te bespreken')
        . "\nAantal: {$details['quantity']}"
        . "\nMateriaal: " . ($material !== '' ? $material : 'graag advies')
        . "\nTechniek: $technique"
        . "\nTekst: " . ($details['personalText'] ?? 'geen')
        . "\nNodig tegen: " . ($details['neededBy'] !== null ? date('d/m/Y', strtotime($details['neededBy'])) : 'geen vaste datum')
        . "\nBudget: " . ($details['budget'] !== null ? BUDGET_LABELS[$details['budget']] : 'nog niet bepaald')
        . "\nBijlagen: $fileList"
        . "\n\n$deliveryText";
    $summary = $designBrief;
}

// --- 1. Send to the admin app --------------------------------------------------

$intakeOk = false;
$requestNumber = null;
if (!empty($config['intake_url']) && !empty($config['intake_key'])) {
    $payload = [
        'type' => 'CUSTOM',
        'clientRef' => 'web-' . bin2hex(random_bytes(8)),
        'customer' => [
            'name' => $name,
            'email' => $email,
            'phone' => $phone !== '' ? $phone : null,
            'isBusiness' => false,
        ],
        'designBrief' => $designBrief !== '' ? $designBrief : null,
        'configuration' => $intakeConfiguration,
    ];
    $ch = curl_init($config['intake_url']);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'X-Api-Key: ' . $config['intake_key']],
        CURLOPT_POSTFIELDS => json_encode($payload, JSON_UNESCAPED_UNICODE),
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 10,
    ]);
    $resp = curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    if ($code === 200 || $code === 201) {
        $intakeOk = true;
        $requestNumber = json_decode((string) $resp, true)['requestNumber'] ?? null;
    } else {
        error_log("Creafluxe intake failed (HTTP $code): " . substr((string) $resp, 0, 500));
    }
}

// --- 2. E-mail to Creafluxe (always, with attachments) -------------------------

function encodeHeader(string $s): string
{
    return '=?UTF-8?B?' . base64_encode($s) . '?=';
}

function sendMail(string $to, string $from, string $subject, string $body, ?string $replyTo = null, array $attachments = []): bool
{
    $boundary = 'cfx-' . bin2hex(random_bytes(12));
    $headers = [
        'From: ' . encodeHeader('Creafluxe') . " <$from>",
        'MIME-Version: 1.0',
        "Content-Type: multipart/mixed; boundary=\"$boundary\"",
    ];
    if ($replyTo) $headers[] = "Reply-To: $replyTo";

    $msg = "--$boundary\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n"
        . chunk_split(base64_encode($body)) . "\r\n";
    foreach ($attachments as $a) {
        $msg .= "--$boundary\r\nContent-Type: {$a['mime']}; name=\"{$a['name']}\"\r\n"
            . "Content-Transfer-Encoding: base64\r\nContent-Disposition: attachment; filename=\"{$a['name']}\"\r\n\r\n"
            . chunk_split(base64_encode((string) file_get_contents($a['path']))) . "\r\n";
    }
    $msg .= "--$boundary--";

    return mail($to, encodeHeader($subject), $msg, implode("\r\n", $headers), '-f' . $from);
}

$adminLine = $intakeOk
    ? 'Staat in de admin-app' . ($requestNumber ? " als aanvraag $requestNumber" : '') . '.'
    : 'LET OP: niet in de admin-app geraakt. Voeg deze aanvraag manueel toe.';

$notifyBody = "Nieuwe aanvraag via creafluxe.be\n\n"
    . "Naam: $name\nE-mail: $email\nTelefoon: " . ($phone !== '' ? $phone : '-') . "\n\n"
    . "$summary\n\n$adminLine\n";

// Files for Creafluxe: what the customer sent, the request itself in a fixed shape
// (aanvraag.json, for the admin app reading this mailbox), and for a configurator
// the configuration for the generator.
$notifyFiles = $files;
$tempFiles = [];
$attach = function (string $name, string $content, string $mime) use (&$notifyFiles, &$tempFiles): void {
    $path = (string) tempnam(sys_get_temp_dir(), 'cfx-');
    file_put_contents($path, $content);
    $tempFiles[] = $path;
    $notifyFiles[] = ['name' => $name, 'path' => $path, 'mime' => $mime];
};
$jsonFlags = JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES;
$attach('aanvraag.json', json_encode([
    'source' => 'creafluxe.be',
    'version' => 1,
    'kind' => $kind === 'configurator' ? $product : $kind,
    'receivedAt' => date('c'),
    'requestNumber' => $requestNumber,
    'customer' => ['name' => $name, 'email' => $email, 'phone' => $phone !== '' ? $phone : null],
    'delivery' => $delivery,
    'technique' => $kind === 'atelier' ? $technique : null,
    'material' => $material !== '' ? $material : null,
    'brief' => $brief !== '' ? $brief : null,
    'details' => $details,
    'product' => $shopItem === null ? null : [
        'id' => $shopItem['id'], 'sku' => $shopItem['sku'] ?? null, 'name' => $shopItem['name'],
        'price' => $shopUnitPrice, 'quantity' => $shopQty,
        'options' => array_map(fn($o) => ['name' => $o['label'], 'value' => $o['value']], $shopOptions),
        'personalText' => $shopText !== '' ? $shopText : null,
    ],
    'configuration' => $configuration,
    'files' => array_column($files, 'name'),
], $jsonFlags) . "\n", 'application/json');
if ($product === 'box') {
    $attach('configuratie-doos.json', json_encode($configuration, $jsonFlags) . "\n", 'application/json');
} elseif ($product === 'organizing-wall') {
    $attach('organizer-wand-config.py.txt', organizingWallGeneratorConfig($configuration), 'text/plain');
} elseif ($product === 'drawer-organizer') {
    // Ready for generate.py --config; the name of the customer is the name of the drawer.
    $attach(drawerOrganizerFileName($name), json_encode(['name' => $name] + $configuration, $jsonFlags) . "\n", 'application/json');
}

$mailOk = sendMail(
    $config['notify_to'],
    $config['mail_from'],
    $subjectPrefix . $name,
    $notifyBody,
    $email,
    $notifyFiles
);
foreach ($tempFiles as $path) @unlink($path);

if (!$intakeOk && !$mailOk) {
    error_log('Creafluxe request lost: intake and mail both failed for ' . $email);
    respond(false, 'Versturen is niet gelukt. Mail je idee naar ' . $config['notify_to'] . ', dan bekijk ik het meteen.', 502);
}

// --- 3. Confirmation to the customer -----------------------------------------

$firstName = explode(' ', $name)[0];
$confirmBody = "Dag $firstName,\n\n"
    . "Bedankt voor je aanvraag bij Creafluxe. Ik heb ze goed ontvangen en bekijk ze zo snel mogelijk. "
    . "Je hoort binnen twee werkdagen van me" . ($kind === 'webshop' ? " met een bevestiging en de betaalgegevens.\n\n" : " met een voorstel en een richtprijs.\n\n")
    . "Wat je me stuurde:\n\n$summary\n\n"
    . "Wil je nog iets toevoegen? Antwoord gewoon op deze e-mail.\n\n"
    . "Tot snel,\nCreafluxe\nBring your design to life\n";

sendMail($email, $config['mail_from'], 'We hebben je aanvraag ontvangen', $confirmBody, $config['notify_to']);

respond(true);
