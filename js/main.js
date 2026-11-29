const byId = id => document.getElementById(id);
const courseSelect = byId('course-select');
const groupSelect = byId('group-select');
const buildingSelect = byId('building-select');
const weekSelect = byId('week-select');
const collator = new Intl.Collator('ru', { numeric: true });
const roomBlacklist = new Set(['22', '32', '39', '17']);

const fullDate = new Intl.DateTimeFormat('ru', {
    timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric'
});
const shortDate = new Intl.DateTimeFormat('ru', {
    timeZone: 'UTC', day: '2-digit', month: '2-digit'
});
const minskDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Minsk' });

let lessons = [];
let groups = [];
let selectedLessons = [];
let section = 'buildings';
let view = 'home-view';
let currentBuilding = '';
let selectedDay = 1;
let dataStatus = 'Загрузка расписания…';

function setOptions(select, entries, placeholder) {
    select.replaceChildren();
    if (placeholder) select.add(new Option(placeholder, ''));
    for (const [value, label] of entries) {
        select.add(new Option(label, value));
    }
    select.disabled = entries.length === 0;
}

function show(nextView) {
    view = nextView;
    for (const panel of document.querySelectorAll('.view-section')) {
        panel.classList.toggle('hidden', panel.id !== view);
    }
   byId('nav-map').classList.toggle(
    'hidden',
    section !== 'buildings' || currentBuilding !== 'K1' || view === 'home-view'
);
    byId('nav-map').classList.toggle('active-icon', view === 'map-view');
    byId('nav-home').classList.toggle('active-icon', view !== 'map-view');
}

function openSection(nextSection) {
    section = nextSection;
    for (const name of ['buildings', 'groups']) {
        const button = byId(`section-${name}`);
        button.classList.toggle('active', name === section);
        button.setAttribute('aria-pressed', String(name === section));
    }
    groupSelect.value = '';
    show(section === 'buildings' ? 'home-view' : 'groups-view');
}

function addDays(date, offset) {
    return new Date(date.getTime() + offset * 86400000);
}

function parseDate(value) {
    if (typeof value !== 'string') return null;
    const legacyDate = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(value);
    const iso = legacyDate ? `${legacyDate[3]}-${legacyDate[2]}-${legacyDate[1]}` : value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
    const date = new Date(`${iso}T00:00:00Z`);
    return Number.isNaN(+date) || date.toISOString().slice(0, 10) !== iso ? null : date;
}

function mondayKey(date) {
    const offset = (date.getUTCDay() + 6) % 7;
    return addDays(date, -offset).toISOString().slice(0, 10);
}

function groupTitle(value) {
    return String(value ?? '').split('(')[0].trim();
}

function renderGroupOptions() {
    const available = groups.filter(group => String(group.course ?? 'unknown') === courseSelect.value);
    const nameCounts = new Map();
    for (const group of available) {
        nameCounts.set(group.title, (nameCounts.get(group.title) ?? 0) + 1);
    }
    setOptions(groupSelect, available.map(group => [
        group.id,
        nameCounts.get(group.title) > 1
            ? [group.title, group.faculty, group.department, `№ ${group.id}`].filter(Boolean).join(' · ')
            : group.title
    ]), 'Выберите группу');
}

function openBuilding(name) {
    currentBuilding = name;
    byId('rooms-title').textContent = `Аудитории — ${name}`;
    show('rooms-view');
    renderRooms();
}

function renderRooms() {
    const container = byId('rooms-container');
    const buildingLessons = lessons.filter(lesson => lesson.building === currentBuilding);
    const rooms = [...new Set(buildingLessons.map(lesson => String(lesson.room ?? '').trim()))]
        .filter(room => room && !roomBlacklist.has(room))
        .sort(collator.compare);

    container.replaceChildren();
    byId('rooms-status').textContent = rooms.length ? '' : dataStatus || 'Нет аудиторий с расписанием.';

    for (const room of rooms) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'room-card';
        button.textContent = `Ауд. ${room}`;
        button.onclick = () => openSchedule(
            `Аудитория ${room} (${currentBuilding})`,
            buildingLessons.filter(lesson => String(lesson.room ?? '').trim() === room)
        );
        container.append(button);
    }
}

function openSchedule(title, records) {
    selectedLessons = records;
    byId('schedule-title').textContent = title;
    byId('btn-back-schedule').textContent = section === 'groups'
        ? '← Назад к выбору группы'
        : '← Назад к аудиториям';

    const weeksWithLessons = [...new Set(records.map(lesson => lesson.week).filter(Boolean))].sort();
const currentWeek = mondayKey(parseDate(minskDate.format(new Date())));
const nextWeek = addDays(parseDate(currentWeek), 7).toISOString().slice(0, 10);
const weeks = [...new Set([currentWeek, nextWeek, ...weeksWithLessons])].sort();

const entries = weeks.map(key => {
    const monday = parseDate(key);
    const saturday = addDays(monday, 5);
    return [key, `${fullDate.format(monday)} — ${fullDate.format(saturday)}`];
});

if (records.some(lesson => !lesson.week)) {
    entries.push(['', 'Записи без даты']);
}

setOptions(weekSelect, entries);
weekSelect.value = weeksWithLessons.includes(currentWeek)
    ? currentWeek
    : weeksWithLessons.find(key => key > currentWeek) ?? weeksWithLessons.at(-1) ?? currentWeek;

    show('schedule-view');
    selectFirstDay();
}

function selectFirstDay() {
    const daysWithLessons = selectedLessons.filter(lesson =>
        lesson.week === weekSelect.value && lesson.day >= 1 && lesson.day <= 6
    ).map(lesson => lesson.day);
    selectedDay = daysWithLessons.length ? Math.min(...daysWithLessons) : 1;
    renderSchedule();
}

function renderSchedule() {
    const monday = parseDate(weekSelect.value);
    const daysNav = byId('days-nav');
    const container = byId('schedule-container');
    daysNav.replaceChildren();
    container.replaceChildren();

    const dayNames = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
    dayNames.forEach((name, index) => {
        const day = index + 1;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'day-btn';
        button.classList.toggle('active', day === selectedDay);
        button.setAttribute('aria-pressed', String(day === selectedDay));
        button.textContent = name;
        if (monday) {
            const label = document.createElement('span');
            label.className = 'date-label';
            label.textContent = shortDate.format(addDays(monday, index));
            button.append(label);
        }
        button.onclick = () => {
            selectedDay = day;
            renderSchedule();
            daysNav.children[index].focus();
        };
        daysNav.append(button);
    });

    const records = selectedLessons
        .filter(lesson => lesson.week === weekSelect.value && lesson.day === selectedDay)
        .sort((a, b) => collator.compare(a.time, b.time));

    byId('schedule-status').textContent = records.length ? '' : 'На этот день пары не опубликованы.';
    for (const lesson of records) {
        const card = document.createElement('article');
        card.className = 'schedule-card';

        const time = document.createElement('p');
        time.className = 'schedule-time';
        time.textContent = [lesson.time, lesson.date].filter(Boolean).join(' · ');

        const subject = document.createElement('h3');
        subject.textContent = lesson.subject;

        const details = document.createElement('p');
        details.className = 'schedule-details';
        details.textContent = [
            lesson.address || lesson.building,
            lesson.room && `Ауд. ${lesson.room}`,
            lesson.teacher,
            section === 'buildings' ? lesson.group : '',
            lesson.subgroup
        ].filter(Boolean).join(' · ');

        card.append(time, subject, details);
        container.append(card);
    }
}

async function fetchSchedule() {
    const response = await fetch('/api/schedule', { cache: 'no-cache' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
}

async function loadData() {
    byId('groups-status').textContent = dataStatus;
    setOptions(courseSelect, [], 'Выберите курс');
    setOptions(groupSelect, [], 'Сначала выберите курс');

    try {
        const data = await fetchSchedule();
        const records = Array.isArray(data) ? data : data.lessons;
        if (!Array.isArray(records)) throw new Error('Неверный формат расписания');

        lessons = records.map(lesson => {
            const date = parseDate(lesson.date_iso) ?? parseDate(lesson.date);
            return {
                ...lesson,
                week: date ? mondayKey(date) : '',
                day: date ? ((date.getUTCDay() + 6) % 7) + 1 : Number(lesson.day)
            };
        });

        if (Array.isArray(data.groups)) {
            groups = data.groups;
        } else {
            const catalog = new Map();
            for (const lesson of lessons) {
                const title = groupTitle(lesson.group);
                if (!title) continue;
                const id = lesson.group_id ?? title;
                if (!catalog.has(id) || catalog.get(id).course == null) {
                    catalog.set(id, { id, title, course: lesson.course });
                }
            }
            groups = [...catalog.values()];
        }
let latestLessonDate = null;

for (const lesson of lessons) {
    const date = parseDate(lesson.date_iso) ?? parseDate(lesson.date);
    if (date && !Number.isNaN(date.getTime()) && (!latestLessonDate || date > latestLessonDate)) {
        latestLessonDate = date;
    }
}

const scheduleDate = latestLessonDate ?? new Date();
const academicYear = scheduleDate.getUTCFullYear() - (scheduleDate.getUTCMonth() < 8 ? 1 : 0);

groups = groups.map(group => {
    const suppliedCourse = Number(group.course);

    if (Number.isInteger(suppliedCourse) && suppliedCourse > 0) {
        return { ...group, course: suppliedCourse };
    }

    const match = /-(\d{2})\d$/.exec(group.title.trim());
    if (!match) return { ...group, course: null };

    const admissionYear = 2000 + Number(match[1]);
    const course = academicYear - admissionYear + 1;

    return { ...group, course: course >= 1 && course <= 6 ? course : null };
});
        groups.sort((a, b) => collator.compare(a.title, b.title));
        const courses = [...new Set(groups.map(group => String(group.course ?? 'unknown')))]
            .sort(collator.compare);
        setOptions(courseSelect, courses.map(course => [
            course, course === 'unknown' ? 'Курс не указан' : `${course} курс`
        ]), 'Выберите курс');

        const cardCodes = new Set([...document.querySelectorAll('.building-card')]
            .map(card => card.dataset.building));
        const addresses = [...new Set(lessons
            .map(lesson => lesson.building)
            .filter(name => name && !cardCodes.has(name)))]
            .sort(collator.compare);
        setOptions(buildingSelect, addresses.map(name => [name, name]), 'Выберите адрес');
        byId('other-buildings').classList.toggle('hidden', addresses.length === 0);
        dataStatus = '';
    } catch (error) {
        console.error(error);
        dataStatus = 'Не удалось загрузить расписание.';
    }

    byId('groups-status').textContent = dataStatus || (groups.length ? '' : 'Группы не найдены.');
    if (view === 'rooms-view') renderRooms();
}

function initAuth() {
    let user;
    try {
        user = JSON.parse(localStorage.getItem('user'));
    } catch {
        user = null;
    }

    const button = byId('auth-btn');
    const loggedIn = Boolean(user && localStorage.getItem('isLoggedIn') === 'true');
    const label = loggedIn ? `Выйти (${user.group_name})` : 'Войти';
    button.title = label;
    button.setAttribute('aria-label', label);
    button.classList.toggle('logged-in', loggedIn);
    button.onclick = () => {
        if (!loggedIn) {
            location.href = 'login.html';
            return;
        }
        localStorage.removeItem('user');
        localStorage.removeItem('isLoggedIn');
        initAuth();
    };
}

byId('section-buildings').onclick = () => openSection('buildings');
byId('section-groups').onclick = () => openSection('groups');
byId('nav-home').onclick = () => openSection('buildings');
const floorSelect = byId('floor-select');
const floorPlan = byId('floor-plan');
const floorLink = byId('floor-link');
const floorStatus = byId('floor-status');

function renderFloorPlan() {
    const floor = floorSelect.value;
    const path = `images/floor-${floor}.jpg`;

    floorLink.classList.add('hidden');
    floorStatus.textContent = 'Загрузка схемы…';
    floorPlan.alt = `Схема корпуса K1, этаж ${floor}. Открыть в полном размере`;
    floorLink.href = path;
    floorPlan.src = path;
}

floorPlan.onload = () => {
    floorLink.classList.remove('hidden');
    floorStatus.textContent = '';
};

floorPlan.onerror = () => {
    floorLink.classList.add('hidden');
    floorStatus.textContent = `Схема ${floorSelect.value}-го этажа пока недоступна.`;
};

floorSelect.onchange = renderFloorPlan;

byId('nav-map').onclick = () => {
    if (byId('nav-map').classList.contains('hidden')) return;
    show('map-view');
    if (!floorPlan.hasAttribute('src')) renderFloorPlan();
};
byId('btn-back-rooms').onclick = () => openSection('buildings');
byId('btn-back-schedule').onclick = () => {
    if (section === 'groups') groupSelect.value = '';
    show(section === 'groups' ? 'groups-view' : 'rooms-view');
};

for (const card of document.querySelectorAll('.building-card')) {
    card.onclick = () => openBuilding(card.dataset.building);
}

buildingSelect.onchange = () => {
    if (buildingSelect.value) openBuilding(buildingSelect.value);
    buildingSelect.value = '';
};

courseSelect.onchange = renderGroupOptions;
groupSelect.onchange = () => {
    const group = groups.find(item => String(item.id) === groupSelect.value);
    if (!group) return;

    openSchedule(`Расписание — ${group.title}`, lessons.filter(lesson =>
        lesson.group_id == null
            ? groupTitle(lesson.group) === group.title
            : String(lesson.group_id) === String(group.id)
    ));
};
weekSelect.onchange = selectFirstDay;

initAuth();
const scheduleReady = loadData();
const mapRooms = document.querySelectorAll('#map-container .map-room');
const roomDialog = byId('room-now-dialog');
const roomStatus = byId('room-now-status');
const roomRecords = byId('room-now-lessons');

const minskClock = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Minsk',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
});

floorSelect.addEventListener('change', () => {
    mapRooms.forEach(marker => marker.classList.add('hidden'));
});

floorPlan.addEventListener('load', () => {
    mapRooms.forEach(marker => {
        marker.classList.toggle('hidden', marker.dataset.floor !== floorSelect.value);
    });
});

function lessonIsInK1(lesson) {
    return lesson.building === 'K1' || [lesson.address, lesson.building].some(value =>
        /^(?:ул\.?\s*)?ожешко\s*,?\s*22$/iu.test(String(value ?? '').trim())
    );
}

function timeInMinutes(value) {
    const [hours, minutes] = value.split(':').map(Number);
    return hours * 60 + minutes;
}

async function showCurrentRoomLesson(roomNumber) {
    byId('room-now-title').textContent = `К1 · Аудитория ${roomNumber}`;
    roomStatus.textContent = 'Проверяем расписание…';
    roomRecords.replaceChildren();
    roomDialog.showModal();

    await scheduleReady;
    if (!roomDialog.open) return;

    if (!lessons.length) {
        roomStatus.textContent = 'Расписание пока недоступно.';
        return;
    }

    const parts = Object.fromEntries(
        minskClock.formatToParts(new Date()).map(part => [part.type, part.value])
    );
    const today = `${parts.year}-${parts.month}-${parts.day}`;
    const time = `${parts.hour}:${parts.minute}`;
    const now = timeInMinutes(time);

    const todayInK1 = lessons.filter(lesson => {
        if (!lessonIsInK1(lesson)) return false;

        const date = parseDate(lesson.date_iso) ?? parseDate(lesson.date);
        return date && !Number.isNaN(date.getTime())
            && date.toISOString().slice(0, 10) === today;
    });

    const current = todayInK1.filter(lesson => {
        if (String(lesson.room ?? '').trim() !== roomNumber) return false;

        const times = String(lesson.time ?? '').match(/\b(?:[01]?\d|2[0-3]):[0-5]\d\b/g);
        if (!times || times.length < 2) return false;

        return timeInMinutes(times[0]) <= now && now < timeInMinutes(times[1]);
    });

    if (!current.length) {
        roomStatus.textContent = todayInK1.length
            ? 'Сейчас по расписанию пары нет.'
            : 'На сегодня в расписании К1 нет записей.';
        return;
    }

    roomStatus.textContent = `Сейчас ${time}, время Гродно`;

    for (const lesson of current) {
        const card = document.createElement('article');
        card.className = 'schedule-card';

        const title = document.createElement('h3');
        title.textContent = lesson.subject || 'Занятие';

        const details = document.createElement('p');
        details.textContent = [lesson.time, lesson.teacher, lesson.group]
            .filter(Boolean).join(' · ');

        card.append(title, details);
        roomRecords.append(card);
    }
}

mapRooms.forEach(marker => {
    marker.onclick = () => showCurrentRoomLesson(marker.dataset.room);
});
function addScheduleSearch() {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'day-btn';
    button.textContent = 'Поиск';
    button.setAttribute('aria-haspopup', 'dialog');
    document.getElementById('section-groups').after(button);

    const dialog = document.createElement('dialog');
    dialog.className = 'student-dialog schedule-search';
    dialog.setAttribute('aria-labelledby', 'schedule-search-title');
    dialog.innerHTML = `
        <div class="student-header">
            <h2 id="schedule-search-title">Поиск по расписанию</h2>
            <form method="dialog">
                <button class="icon-btn" aria-label="Закрыть">×</button>
            </form>
        </div>
        <form class="schedule-search-form" role="search">
            <label>Искать по
                <select class="floor-select" name="field">
                    <option value="all">Всем полям</option>
                    <option value="subject">Предмету</option>
                    <option value="teacher">Преподавателю</option>
                    <option value="room">Кабинету</option>
                </select>
            </label>
            <label>Запрос
                <input class="floor-select" type="search" name="query"
                       placeholder="Например, программирование, Иванов или 122" required>
            </label>
            <button class="day-btn" type="submit">Найти</button>
        </form>
        <p class="schedule-search-status" role="status"></p>
        <div class="schedule-grid schedule-search-results"></div>
    `;
    document.body.append(dialog);

    const form = dialog.querySelector('.schedule-search-form');
    const input = form.elements.namedItem('query');
    const field = form.elements.namedItem('field');
    const submit = form.querySelector('[type="submit"]');
    const status = dialog.querySelector('.schedule-search-status');
    const results = dialog.querySelector('.schedule-search-results');
    const searchableFields = ['subject', 'teacher', 'room'];

    const normalize = value => String(value ?? '').toLocaleLowerCase('ru')
        .replace(/ё/g, 'е').trim().replace(/\s+/g, ' ');

    const roomText = value => normalize(value)
        .replace(/^(?:ауд(?:итория)?|каб(?:инет)?)\.?\s*/, '')
        .replace(/^№\s*/, '');

    button.onclick = () => {
        dialog.showModal();
        input.focus();
    };

    form.onsubmit = async event => {
        event.preventDefault();
        results.replaceChildren();

        const query = normalize(input.value);
        if (!query) {
            status.textContent = 'Введи запрос.';
            return;
        }

        const selectedField = field.value;
        const roomQuery = roomText(query);
        const findRoomNumber = (selectedField === 'all' || selectedField === 'room')
            && /^\d+[a-zа-я]?$/.test(roomQuery);
        const words = query.split(' ');
        const keys = selectedField === 'all' ? searchableFields : [selectedField];

        submit.disabled = true;
        status.textContent = 'Поиск…';

        try {
            await scheduleReady;

            if (!lessons.length) {
                status.textContent = 'Расписание пока недоступно.';
                return;
            }

            const matches = [];
            for (const lesson of lessons) {
                const date = parseDate(lesson.date_iso) ?? parseDate(lesson.date);
                if (Number(lesson.day) === 7 || date?.getUTCDay() === 0) continue;

                const fields = keys.map(key => normalize(lesson[key]));
                const matchesQuery = findRoomNumber
                    ? roomText(lesson.room).split(/[^a-zа-я0-9]+/).includes(roomQuery)
                    : words.every(word => fields.some(value => value.includes(word)));

                if (matchesQuery) matches.push({ lesson, date });
            }

            matches.sort((a, b) => (+a.date || 0) - (+b.date || 0)
                || collator.compare(a.lesson.time ?? '', b.lesson.time ?? ''));

            const limit = 100;
            status.textContent = matches.length > limit
                ? `Найдено ${matches.length}. Показаны первые ${limit}. Уточни запрос.`
                : (matches.length ? `Найдено занятий: ${matches.length}` : 'Занятия не найдены.');

            for (const { lesson } of matches.slice(0, limit)) {
                const card = document.createElement('article');
                card.className = 'schedule-card';

                const time = document.createElement('p');
                time.className = 'schedule-time';
                time.textContent = [lesson.date || lesson.date_iso, lesson.time]
                    .filter(Boolean).join(' · ');

                const title = document.createElement('h3');
                title.textContent = lesson.subject || 'Занятие';

                const details = document.createElement('p');
                details.className = 'schedule-details';
                details.textContent = [
                    lesson.teacher,
                    lesson.group,
                    lesson.address || lesson.building,
                    lesson.room && `Ауд. ${lesson.room}`
                ].filter(Boolean).join(' · ');

                card.append(time, title, details);
                results.append(card);
            }
        } catch {
            status.textContent = 'Не удалось выполнить поиск.';
        } finally {
            submit.disabled = false;
        }
    };
}

addScheduleSearch();

window.openMyGroupSchedule = async student => {
    await scheduleReady;

    const groupName = String(student.group_name ?? '').trim();
    if (!groupName) throw new Error('В профиле не указана группа.');
    if (!groups.length) throw new Error('Список групп недоступен. Обнови страницу.');

    let matches = groups.filter(group => group.title.trim() === groupName);
    if (!matches.length) {
        throw new Error(`Группа «${groupName}» не найдена в расписании.`);
    }

    if (matches.length > 1) {
        matches = matches.filter(group =>
            (!student.course || Number(group.course) === Number(student.course)) &&
            (!student.faculty || group.faculty === student.faculty)
        );

        if (matches.length !== 1) {
            throw new Error(
                'Есть группы с одинаковым названием. Выбери свою в разделе «Расписание групп».'
            );
        }
    }

    const group = matches[0];
    openSection('groups');
    courseSelect.value = String(group.course ?? 'unknown');
    renderGroupOptions();
    groupSelect.value = String(group.id);
    groupSelect.dispatchEvent(new Event('change'));
};