<?php
header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: GET, POST, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type, Authorization");
header('Content-Type: application/json; charset=utf-8');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

require 'db.php';
$requestUri = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);

if ($requestUri === '/api/schedule' && $_SERVER['REQUEST_METHOD'] === 'GET') {
    $cursor = $scheduleCollection->find([], ['projection' => ['_id' => 0]]);
    $data = iterator_to_array($cursor);
    array_walk_recursive($data, function(&$value) {
        if (is_string($value)) $value = mb_convert_encoding($value, 'UTF-8', 'auto');
    });
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

if ($requestUri === '/api/groups' && $_SERVER['REQUEST_METHOD'] === 'GET') {
    $groups = $scheduleCollection->distinct('group');
    $cleanGroups = [];
    foreach ($groups as $g) {
        if ($g) {
            $g = mb_convert_encoding($g, 'UTF-8', 'auto');
            $cleanGroups[] = trim(explode('(', $g)[0]);
        }
    }
    echo json_encode(array_values(array_unique($cleanGroups)), JSON_UNESCAPED_UNICODE);
    exit;
}

if ($requestUri === '/api/auditoriums' && $_SERVER['REQUEST_METHOD'] === 'GET') {
    $rooms = $scheduleCollection->distinct('room');
    $cleanRooms = [];
    foreach ($rooms as $room) {
        if ($room) {
            $room = mb_convert_encoding($room, 'UTF-8', 'auto');
            $cleanRooms[] = trim($room);
        }
    }
    sort($cleanRooms);
    echo json_encode(array_values(array_unique($cleanRooms)), JSON_UNESCAPED_UNICODE);
    exit;
}

if ($requestUri === '/api/register' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    $data = json_decode(file_get_contents('php://input'), true);
    if ($usersCollection->findOne(['email' => $data['email']])) {
        http_response_code(400);
        echo json_encode(["detail" => "Пользователь уже существует"], JSON_UNESCAPED_UNICODE);
        exit;
    }
    $usersCollection->insertOne([
        'email' => $data['email'],
        'password' => hash('sha256', $data['password']),
        'group_name' => $data['group_name']
    ]);
    echo json_encode(["email" => $data['email'], "group_name" => $data['group_name']], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($requestUri === '/api/login' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    $data = json_decode(file_get_contents('php://input'), true);
    $user = $usersCollection->findOne([
        'email' => $data['email'],
        'password' => hash('sha256', $data['password'])
    ]);
    if (!$user) {
        http_response_code(401);
        echo json_encode(["detail" => "Неверный email или пароль"], JSON_UNESCAPED_UNICODE);
        exit;
    }
    echo json_encode(["email" => $user['email'], "group_name" => $user['group_name']], JSON_UNESCAPED_UNICODE);
    exit;
}

http_response_code(404);
echo json_encode(["detail" => "Not Found"], JSON_UNESCAPED_UNICODE);
?>