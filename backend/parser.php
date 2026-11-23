<?php
require 'db.php';
$url = "https://raspisanie.grsu.by/TimeTable/UMU.aspx";
$cookieFile = "cookies.txt";

function sendRequest($url, $postData = null, $cookieFile) {
    $ch = curl_init();
    curl_setopt($ch, CURLOPT_URL, $url);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_COOKIEFILE, $cookieFile);
    curl_setopt($ch, CURLOPT_COOKIEJAR, $cookieFile);
    curl_setopt($ch, CURLOPT_TIMEOUT, 30);
    
    // Настройки для обхода ошибок TLS
    curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false);
    curl_setopt($ch, CURLOPT_SSL_VERIFYHOST, 0);
    curl_setopt($ch, CURLOPT_SSL_CIPHER_LIST, 'DEFAULT@SECLEVEL=1');
    curl_setopt($ch, CURLOPT_SSLVERSION, CURL_SSLVERSION_TLSv1_2);

    // Заголовки для маскировки под браузер
    curl_setopt($ch, CURLOPT_USERAGENT, 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
    curl_setopt($ch, CURLOPT_HTTPHEADER, [
        'Accept: text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
        'Accept-Language: ru-RU,ru;q=0.8,en-US;q=0.5,en;q=0.3',
        'Connection: keep-alive',
        'Upgrade-Insecure-Requests: 1'
    ]);

    if ($postData) {
        curl_setopt($ch, CURLOPT_POST, true);
        curl_setopt($ch, CURLOPT_POSTFIELDS, http_build_query($postData));
    }
    
    $result = curl_exec($ch);
    
    if (curl_errno($ch)) {
        echo "cURL Error: " . curl_error($ch) . "\n";
        return false;
    }
    
    return $result;
}

function getHiddenFields($html) {
    if (empty($html)) {
        return [];
    }

    $dom = new DOMDocument();
    libxml_use_internal_errors(true);
    // Принудительно указываем UTF-8 для DOMDocument, чтобы он не ломал русские буквы
    $dom->loadHTML('<?xml encoding="utf-8" ?>' . $html);
    $xpath = new DOMXPath($dom);
    $fields = [];
    foreach (['__VIEWSTATE', '__EVENTVALIDATION', '__VIEWSTATEGENERATOR'] as $field) {
        $node = $xpath->query("//input[@name='$field']")->item(0);
        if ($node) $fields[$field] = $node->getAttribute('value');
    }
    return $fields;
}

echo "Начинаем парсинг...\n";
$html = sendRequest($url, null, $cookieFile);

if ($html === false || empty($html)) {
    die("❌ Ошибка: не удалось получить стартовую страницу.\n");
}

$fields = getHiddenFields($html);
$post = $fields + ['__EVENTTARGET' => 'ddlFaculty', 'ddlFaculty' => '3'];
$html = sendRequest($url, $post, $cookieFile);

if ($html === false || empty($html)) {
    die("❌ Ошибка: не удалось получить список факультетов.\n");
}

$fields = getHiddenFields($html);
$parsedData = [];
$monday = date('d.m.Y 0:00:00', strtotime('monday this week'));

foreach (['1', '2', '3', '4'] as $course) {
    $post = $fields + ['__EVENTTARGET' => 'ddlCourses', 'ddlFaculty' => '3', 'ddlCourses' => $course];
    $html = sendRequest($url, $post, $cookieFile);

    if ($html === false || empty($html)) {
        echo "⚠️ Не удалось получить данные для курса $course, пропускаем.\n";
        continue;
    }

    $fields = getHiddenFields($html);
    $dom = new DOMDocument();
    libxml_use_internal_errors(true);
    $dom->loadHTML('<?xml encoding="utf-8" ?>' . $html);
    $xpath = new DOMXPath($dom);
    $groupNodes = $xpath->query("//select[@name='ddlGroups']/option");
    
    if ($groupNodes->length === 0) {
        echo "⚠️ Не найдено групп для курса $course.\n";
        continue;
    }

    foreach ($groupNodes as $node) {
        $groupId = $node->getAttribute('value');
        $groupName = trim($node->nodeValue);
        
        if (empty($groupId)) continue;

        echo "Парсим группу: $groupName...\n";
        
        $post = $fields + [
            'ddlFaculty' => '3', 
            'ddlDepartment' => '2', 
            'ddlCourses' => $course, 
            'ddlGroups' => $groupId, 
            'ddlWeek' => $monday, 
            'btnShowTT' => 'Показать'
        ];
        
        $res = sendRequest($url, $post, $cookieFile);

        if ($res === false || empty($res)) {
            echo "⚠️ Ошибка при запросе расписания для группы $groupName.\n";
            continue;
        }

        $dom = new DOMDocument();
        libxml_use_internal_errors(true);
        $dom->loadHTML('<?xml encoding="utf-8" ?>' . $res);
        $xpath = new DOMXPath($dom);
        $rows = $xpath->query("//table[@id='TT']//tr");
        
        if ($rows->length === 0) {
            echo "   (нет данных в таблице)\n";
            continue;
        }

        $currentDay = 0;
        $currentDate = "";
        
        foreach ($rows as $row) {
            $tds = $row->getElementsByTagName('td');
            if ($tds->length == 0) continue;
            
            $firstTd = trim($tds->item(0)->nodeValue);
            $dateSpan = $xpath->query(".//span[@class='date']", $tds->item(0))->item(0);
            if ($dateSpan) $currentDate = trim($dateSpan->nodeValue);
            
            if (mb_strpos($firstTd, 'Понедельник') !== false) $currentDay = 1;
            elseif (mb_strpos($firstTd, 'Вторник') !== false) $currentDay = 2;
            elseif (mb_strpos($firstTd, 'Среда') !== false) $currentDay = 3;
            elseif (mb_strpos($firstTd, 'Четверг') !== false) $currentDay = 4;
            elseif (mb_strpos($firstTd, 'Пятница') !== false) $currentDay = 5;
            elseif (mb_strpos($firstTd, 'Суббота') !== false) $currentDay = 6;
            
            $time = ""; $subject = ""; $teacher = ""; $room = ""; $subgroup = "";
            
            if ($tds->length == 6) {
                $time = trim($tds->item(1)->nodeValue); $subject = trim($tds->item(3)->nodeValue);
                $teacher = trim($tds->item(4)->nodeValue); $roomText = trim($tds->item(5)->nodeValue);
                $subgroup = trim($tds->item(2)->nodeValue);
            } elseif ($tds->length == 5) {
                $time = trim($tds->item(0)->nodeValue); $subject = trim($tds->item(2)->nodeValue);
                $teacher = trim($tds->item(3)->nodeValue); $roomText = trim($tds->item(4)->nodeValue);
                $subgroup = trim($tds->item(1)->nodeValue);
            } else { 
                continue; 
            }
            
            if (empty($time) || mb_strpos($time, 'Время') !== false) continue;
            
            preg_match('/ауд\.\s*([0-9]+[а-яА-Яa-zA-Z]*)/iu', $roomText, $matches);
            if (!isset($matches[1])) continue;
            $room = $matches[1];
            if ($room == '17') $room = '317';
            
            if ($currentDay > 0) {
                $groupDisplay = $groupName;
                if ($subgroup) $groupDisplay .= " ($subgroup)";
                
                // ГЛАВНОЕ ИСПРАВЛЕНИЕ: Конвертируем каждую строку в UTF-8 перед сохранением
                $parsedData[] = [
                    'day' => $currentDay, 
                    'date' => mb_convert_encoding($currentDate, 'UTF-8', 'auto'), 
                    'time' => mb_convert_encoding($time, 'UTF-8', 'auto'),
                    'subject' => mb_convert_encoding($subject, 'UTF-8', 'auto'), 
                    'room' => mb_convert_encoding($room, 'UTF-8', 'auto'), 
                    'teacher' => mb_convert_encoding($teacher, 'UTF-8', 'auto'), 
                    'group' => mb_convert_encoding($groupDisplay, 'UTF-8', 'auto')
                ];
            }
        }
        sleep(1); 
    }
}

if (isset($scheduleCollection)) {
    $scheduleCollection->deleteMany([]);
    if (count($parsedData) > 0) {
        $scheduleCollection->insertMany($parsedData);
        echo "✅ УСПЕХ! Загружено " . count($parsedData) . " пар.\n";
    } else {
        echo "❌ Не удалось спарсить данные (возможно, сайт вернул пустую таблицу).\n";
    }
} else {
    echo "❌ Ошибка: не удалось подключиться к MongoDB. Проверьте db.php\n";
}
?>