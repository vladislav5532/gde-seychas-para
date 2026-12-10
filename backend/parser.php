<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit;
}

const GRSU_API = 'https://api.grsu.by/1.x/app2/';

// Укажи точные адреса из API для карточек K1–K3.
$buildingByAddress = [
    // 'Адрес из API' => 'K1',
];

function grsu(string $method, array $params = []): array
{
    static $curl = null;
    if ($curl === null) {
        $curl = curl_init();
        curl_setopt_array($curl, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => 10,
            CURLOPT_TIMEOUT => 30,
            CURLOPT_HTTPHEADER => ['Accept: application/json'],
        ]);
        if (PHP_OS_FAMILY === 'Windows' && defined('CURLSSLOPT_NATIVE_CA')) {
            curl_setopt($curl, CURLOPT_SSL_OPTIONS, CURLSSLOPT_NATIVE_CA);
        }
    }

    $path = $method . ($params ? '?' . http_build_query($params) : '');

    for ($attempt = 1; $attempt <= 3; $attempt++) {
        $base = $method === 'getGroupSchedule' && $attempt === 2
            ? 'https://api.grsu.by/1.x/app1/'
            : GRSU_API;

        curl_setopt($curl, CURLOPT_URL, $base . $path);

        $body = curl_exec($curl);
        $status = (int) curl_getinfo($curl, CURLINFO_HTTP_CODE);
        $error = curl_error($curl);

        if ($body !== false && $status === 200) {
            $data = json_decode($body, true);

            if (is_array($data)) {
                if (!isset($data['error'])) {
                    return $data;
                }

                if ($method === 'getGroups'
                    && (string) ($data['error']['code'] ?? '') === '23009') {
                    return ['items' => []];
                }

                throw new RuntimeException(
                    $method . ': ' . ($data['error']['desc'] ?? 'ошибка API')
                );
            }

            $error = 'некорректный JSON';
        }

        if ($attempt < 3) {
            sleep($attempt);
        }
    }

    throw new RuntimeException(
        "$method: HTTP $status $error (" . http_build_query($params) . ')'
    );
}

function apiItems(array $response, string $key): array
{
    if (!isset($response[$key]) || !is_array($response[$key])) {
        throw new RuntimeException("API не вернул список $key");
    }

    return $response[$key];
}

function importDate(string $value): DateTimeImmutable
{
    $date = DateTimeImmutable::createFromFormat(
        '!Y-m-d',
        $value,
        new DateTimeZone('Europe/Minsk')
    );

    if ($date === false || $date->format('Y-m-d') !== $value) {
        throw new InvalidArgumentException("Неверная дата: $value. Используй ГГГГ-ММ-ДД.");
    }

    return $date;
}

function loadGroups(): array
{

    $faculties = apiItems(grsu('getFaculties'), 'items');
    $departments = apiItems(grsu('getDepartments'), 'items');
    $groups = [];

    foreach ($faculties as $faculty) {

        foreach ($departments as $department) {
            for ($course = 1; $course <= 6; $course++) {
                $response = grsu('getGroups', [
                    'facultyId' => $faculty['id'],
                    'departmentId' => $department['id'],
                    'course' => $course,
                ]);

                foreach (apiItems($response, 'items') as $item) {
                    $id = (string) $item['id'];

                    $groups[$id] ??= [
                        '_kind' => 'group',
                        'id' => $id,
                        'title' => trim($item['title']),
                        'course' => $course,
                        'faculty' => $faculty['title'],
                        'department' => $department['title'],
                    ];
                }
            }
        }

        printf(
            "Факультет: %s. Всего найдено групп: %d\n",
            $faculty['title'],
            count($groups)
        );
    }

    return array_values($groups);
}

function loadLessons(
    array $group,
    DateTimeImmutable $start,
    DateTimeImmutable $end,
    array $buildings
): Generator {
    $response = grsu('getGroupSchedule', [
        'groupId' => $group['id'],
        'dateStart' => $start->format('d.m.Y'),
        'dateEnd' => $end->format('d.m.Y'),
    ]);

    if ((string) ($response['count'] ?? '') === '0' && !isset($response['days'])) {
        return;
    }

    foreach (apiItems($response, 'days') as $day) {
        $date = importDate($day['date']);

        if ($date < $start || $date > $end) {
            continue;
        }

        foreach (apiItems($day, 'lessons') as $lesson) {
            $address = trim((string) ($lesson['address'] ?? ''));
            $time = array_filter([$lesson['timeStart'] ?? '', $lesson['timeEnd'] ?? '']);
            $subject = array_filter([$lesson['title'] ?? '', $lesson['type'] ?? '']);

            yield [
                '_kind' => 'lesson',
                'building' => $buildings[$address] ?? $address,
                'address' => $address,
                'day' => (int) $date->format('N'),
                'date' => $date->format('d.m.Y'),
                'date_iso' => $date->format('Y-m-d'),
                'time' => implode('–', $time),
                'subject' => implode(' · ', $subject),
                'room' => trim((string) ($lesson['room'] ?? '')),
                'teacher' => (string) ($lesson['teacher']['fullname'] ?? ''),
                'group' => $group['title'],
                'group_id' => $group['id'],
                'course' => $group['course'],
                'subgroup' => (string) ($lesson['subgroup']['title'] ?? ''),
            ];
        }
    }
}

$staging = null;

try {
    require __DIR__ . '/db.php';

    $lockPath = sys_get_temp_dir() . '/grsu-schedule-' . hash('sha256', __DIR__) . '.lock';
    $importLock = fopen($lockPath, 'c');
    if ($importLock === false || !flock($importLock, LOCK_EX | LOCK_NB)) {
        throw new RuntimeException('Не удалось получить блокировку импорта. Возможно, расписание уже обновляется.');
    }

    $today = new DateTimeImmutable('today', new DateTimeZone('Europe/Minsk'));
    $firstMonday = $today->modify('monday this week');
    $argument = $argv[1] ?? '--weeks=2';

    if ($argument === '--weeks=1' || $argument === '--weeks=2') {
        $weeks = (int) substr($argument, -1);
        $start = $firstMonday;
        $end = $start->modify('+' . (7 * ($weeks - 1) + 5) . ' days');
    } elseif (isset($argv[2])) {
        $start = importDate($argument);
        $end = importDate($argv[2]);
    } else {
        throw new InvalidArgumentException(
            'Укажи --weeks=1, --weeks=2 или две даты ГГГГ-ММ-ДД.'
        );
    }

    printf("Период импорта: %s — %s\n", $start->format('d.m.Y'), $end->format('d.m.Y'));

    if ($start > $end) {
        throw new InvalidArgumentException('Дата начала позже даты окончания.');
    }

    $groups = loadGroups();

    if (!$groups) {
        throw new RuntimeException('API не вернул ни одной группы.');
    }

    $manager = $scheduleCollection->getManager();
    $database = $scheduleCollection->getDatabaseName();
    $stagingName = 'schedule_import_' . bin2hex(random_bytes(6));
    $staging = new MongoDB\Collection($manager, $database, $stagingName);
    $staging->insertMany($groups);

    $batch = [];
    $total = 0;

    foreach ($groups as $i => $group) {
        foreach (loadLessons($group, $start, $end, $buildingByAddress) as $lesson) {
            $batch[] = $lesson;
            $total++;

            if (count($batch) === 500) {
                $staging->insertMany($batch);
                $batch = [];
            }
        }

        if (($i + 1) % 50 === 0) {
            printf("Обработано групп: %d/%d\n", $i + 1, count($groups));
        }
    }

    if (!$total) {
        throw new RuntimeException('API не вернул занятий за указанный период.');
    }

    if ($batch) {
        $staging->insertMany($batch);
    }

    $staging->createIndex(['_kind' => 1]);
    $staging->insertOne(['_kind' => 'import', 'updated_at' => gmdate(DATE_ATOM)]);

    $manager->executeWriteCommand('admin', new MongoDB\Driver\Command([
        'renameCollection' => $database . '.' . $stagingName,
        'to' => $database . '.' . $scheduleCollection->getCollectionName(),
        'dropTarget' => true,
    ]));

    printf("Загружено групп: %d. Занятий: %d.\n", count($groups), $total);
} catch (Throwable $error) {
    if ($staging !== null) {
        try {
            $staging->drop();
        } catch (Throwable $cleanupError) {
            fwrite(STDERR, "Сбой удаления временной коллекции: {$cleanupError->getMessage()}\n");
        }
    }

    fwrite(STDERR, "Сбой импорта: {$error->getMessage()}\n");
    exit(1);
}
