<?php
require __DIR__ . '/vendor/autoload.php';
$uri = "mongodb://localhost:27017/";
$client = new MongoDB\Client($uri);
$db = $client->gde_seychas_para;
$usersCollection = $db->users;
$scheduleCollection = $db->schedule;
