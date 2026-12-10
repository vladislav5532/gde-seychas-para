<?php
declare(strict_types=1);

function startStudentSession(): void
{
    session_name('GRSUSESSID');

    if (!session_start([
        'use_strict_mode' => 1,
        'cookie_path' => '/',
        'cookie_httponly' => true,
        'cookie_samesite' => 'Strict',
        'cookie_secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
    ])) {
        throw new RuntimeException('Не удалось открыть сессию');
    }
}

function signInStudent(string $email): void
{
    startStudentSession();

    if (!session_regenerate_id(true)) {
        throw new RuntimeException('Не удалось обновить сессию');
    }

    $_SESSION = ['student_email' => $email];
    session_write_close();
}

function routeStudent(
    string $path,
    string $method,
    MongoDB\Collection $users,
    MongoDB\Collection $schedule
): bool {
    if (!in_array($path, ['/api/session', '/api/student', '/api/logout'], true)) {
        return false;
    }

    header('Cache-Control: no-store');

    $allowed = $path === '/api/logout' ? 'POST' : 'GET';
    if ($method !== $allowed) {
        header('Allow: ' . $allowed);
        jsonResponse(['detail' => 'Метод недоступен'], 405);
        return true;
    }

    startStudentSession();

    if ($path === '/api/logout') {
        $_SESSION = [];
        session_destroy();

        setcookie(session_name(), '', [
            'expires' => time() - 3600,
            'path' => '/',
            'httponly' => true,
            'samesite' => 'Strict',
            'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
        ]);

        jsonResponse(['ok' => true]);
        return true;
    }

    $email = $_SESSION['student_email'] ?? null;
    session_write_close();

    if ($path === '/api/session') {
        jsonResponse(['loggedIn' => is_string($email)]);
        return true;
    }

    if (!is_string($email)) {
        jsonResponse(['detail' => 'Войди в аккаунт'], 401);
        return true;
    }

    $account = $users->findOne(['email' => $email], [
        'projection' => [
            '_id' => 0,
            'email' => 1,
            'group_name' => 1,
            'full_name' => 1,
            'faculty' => 1,
            'course' => 1,
            'grades' => 1,
            'absences' => 1,
        ],
        'typeMap' => ['root' => 'array', 'document' => 'array', 'array' => 'array'],
    ]);

    if ($account === null) {
        jsonResponse(['detail' => 'Аккаунт не найден'], 401);
        return true;
    }

    $groupName = trim((string) ($account['group_name'] ?? ''));
    if ($groupName !== '' && (empty($account['faculty']) || empty($account['course']))) {
        $filter = ['_kind' => 'group', 'title' => $groupName];
        foreach (['faculty', 'course'] as $key) {
            if (!empty($account[$key])) {
                $filter[$key] = $key === 'course' ? (int) $account[$key] : $account[$key];
            }
        }

        $matches = $schedule->find($filter, [
            'projection' => ['_id' => 0, 'faculty' => 1, 'course' => 1],
            'limit' => 2,
        ])->toArray();
        if (count($matches) === 1) {
            foreach (['faculty', 'course'] as $key) {
                if (empty($account[$key]) && !empty($matches[0][$key])) {
                    $account[$key] = $matches[0][$key];
                }
            }
        }
    }

    foreach (['grades', 'absences'] as $key) {
        $account[$key] = array_values(is_array($account[$key] ?? null) ? $account[$key] : []);
    }

    jsonResponse($account);
    return true;
}
