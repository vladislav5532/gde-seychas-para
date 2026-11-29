const buildingsButton = document.getElementById('show-buildings');
const groupsButton = document.getElementById('show-groups');
const buildingsGrid = document.querySelector('#home-view .buildings-grid');
const groupBrowser = document.getElementById('group-browser');

const courseSelect = document.getElementById('course-select');
const groupSelect = document.getElementById('group-select');
const weekSelect = document.getElementById('week-select');
const statusText = document.getElementById('group-status');
const lessonList = document.getElementById('group-lessons');

let catalog = null;
let loadingCatalog = false;
let weeks = {};
let requestNumber = 0;

const dateFormat = new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC'
});

const dayFormat = new Intl.DateTimeFormat('ru-RU', {
    weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC'
});

function dateFromISO(value) {
    return new Date(`${value}T00:00:00Z`);
}

function mondayOf(value) {
    const date = dateFromISO(value);
    date.setUTCDate(date.getUTCDate() - (date.getUTCDay()