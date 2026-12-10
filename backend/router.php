<?php
declare(strict_types=1);

$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);

if ($path === '/') {
    header('Location: /index.html', true, 302);
    return;
}

$publicPages = ['/index.html', '/login.html', '/register.html', '/css/style.css'];

if (in_array($path, $publicPages, true)
    || preg_match('~^/js/(main|login|reg|student|group-picker)\.js$~D', $path)
    || preg_match('~^/images/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp|svg)$~Di', $path)
) {
    return false;
}

if (str_starts_with($path, '/api/')) {
    require __DIR__ . '/index.php';
    return;
}

http_response_code(404);
