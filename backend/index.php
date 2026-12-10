<?php
declare(strict_types=1);

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
header('Content-Type: application/json; charset=utf-8');

const JSON_FLAGS = JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE | JSON_THROW_ON_ERROR;

function jsonResponse(array $body, int $status = 200): void
{
    http_response_code($status);
    echo json_encode($body, JSON_FLAGS);
}

function writeJsonArray(iterable $documents): void
{
    echo '[';
    $separator = '';

    foreach ($documents as $document) {
        echo $separator, json_encode($document, JSON_FLAGS);
        $separator = ',';
    }

    echo ']';
}

function readCredentials(bool $registration): ?array
{
    $data = json_decode(file_get_contents('php://input'), true);

    if (!is_array($data)
        || !is_string($data['email'] ?? null)
        || !filter_var($data['email'], FILTER_VALIDATE_EMAIL)
        || !is_string($data['password'] ?? null)
        || $data['password'] === ''
        || ($registration && (!is_string($data['group_name'] ?? null) || trim($data['group_name']) === ''))
    ) {
        return null;
    }

    return $data;
}

$method = $_SERVER['REQUEST_METHOD'];
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);

if ($method === 'OPTIONS') {
    http_response_code(204);
    exit;
}

try {
    require __DIR__ . '/db.php';
    require_once __DIR__ . '/student.php';

    if (routeStudent($path, $method, $usersCollection, $scheduleCollection)) {
        exit;
    }

    if ($method === 'GET' && $path === '/api/schedule') {
        $groupFilter = ['_kind' => 'group'];
        $lessonFilter = ['_kind' => ['$nin' => ['group', 'import']]];
        $projection = ['projection' => ['_id' => 0, '_kind' => 0]];
        $lessons = $scheduleCollection->find($lessonFilter, $projection);

        if ($scheduleCollection->findOne($groupFilter) === null) {
            writeJsonArray($lessons);
            exit;
        }

        $import = $scheduleCollection->findOne(['_kind' => 'import']);
        $updatedAt = $import['updated_at'] ?? null;
        if ($updatedAt === null) {
            $lastLesson = $scheduleCollection->findOne($lessonFilter, [
                'projection' => ['_id' => 1],
                'sort' => ['_id' => -1],
            ]);
            $lastId = $lastLesson['_id'] ?? null;
            if ($lastId instanceof MongoDB\BSON\ObjectId) {
                $updatedAt = gmdate(DATE_ATOM, $lastId->getTimestamp());
            }
        }

        $groups = $scheduleCollection->find($groupFilter, $projection);
        echo '{"groups":';
        writeJsonArray($groups);
        echo ',"lessons":';
        writeJsonArray($lessons);
        echo ',"updated_at":', json_encode($updatedAt, JSON_FLAGS);
        echo '}';
        exit;
    }

    if ($method === 'GET' && $path === '/api/groups') {
        $groups = $scheduleCollection->distinct('title', ['_kind' => 'group']);

        if (!$groups) {
            $groups = array_map(
                static fn ($name): string => trim(explode('(', (string) $name, 2)[0]),
                $scheduleCollection->distinct('group')
            );
        }

        $groups = array_values(array_unique(array_filter($groups)));
        sort($groups, SORT_NATURAL);
        jsonResponse($groups);
        exit;
    }

    if ($method === 'POST' && ($path === '/api/register' || $path === '/api/login')) {
        $registration = $path === '/api/register';
        $data = readCredentials($registration);

        if ($data === null) {
            jsonResponse(['detail' => 'Проверь email, пароль и выбранную группу'], 400);
            exit;
        }

        $user = $usersCollection->findOne(['email' => $data['email']]);
        $passwordHash = hash('sha256', $data['password']);

        if ($registration) {
            if ($user !== null) {
                jsonResponse(['detail' => 'Пользователь уже существует'], 400);
                exit;
            }

            $group = trim($data['group_name']);
            $usersCollection->insertOne([
                'email' => $data['email'],
                'password' => $passwordHash,
                'group_name' => $group,
            ]);
            signInStudent($data['email']);
            jsonResponse(['email' => $data['email'], 'group_name' => $group]);
            exit;
        }

        if ($user === null || !hash_equals((string) $user['password'], $passwordHash)) {
            jsonResponse(['detail' => 'Неверный email или пароль'], 401);
            exit;
        }
        signInStudent((string) $user['email']);
        jsonResponse(['email' => $user['email'], 'group_name' => $user['group_name']]);
        exit;
    }
    jsonResponse(['detail' => 'Маршрут не найден'], 404);
} catch (Throwable $error) {
    error_log($error->getMessage());

    if (!headers_sent()) {
        jsonResponse(['detail' => 'Ошибка сервера'], 500);
    }
}
