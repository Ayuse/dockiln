<?php
// PHP 8 CLI with allow_url_fopen. Run with a workspace key in the environment.
function requestDoc(string $path, ?array $payload = null): string {
    $base = getenv('DOCKILN_URL') ?: 'http://localhost:3000';
    $opts = ['method' => $payload === null ? 'GET' : 'POST', 'timeout' => 12,
        'follow_location' => 0, 'header' => "Authorization: Bearer " . getenv('DOCKILN_API_KEY') . "\r\nContent-Type: application/json"];
    if ($payload !== null) $opts['content'] = json_encode($payload, JSON_THROW_ON_ERROR);
    $result = file_get_contents($base . $path, false, stream_context_create(['http' => $opts]));
    if ($result === false) throw new RuntimeException('DocKiln request failed');
    return $result;
}
$job = json_decode(requestDoc('/v1/documents', ['html' => '<h1>Order confirmed</h1>']), true);
for ($i=0; $i<30; $i++) {
    $result = json_decode(requestDoc('/v1/documents/' . $job['id']), true);
    if ($result['status'] === 'completed') { file_put_contents('order.pdf', requestDoc($result['download'])); exit; }
    if ($result['status'] === 'failed') throw new RuntimeException($result['error']);
    sleep(2);
}
throw new RuntimeException('Job still processing: ' . $job['id']);
