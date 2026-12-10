document.addEventListener('DOMContentLoaded', () => {
    const byId = id => document.getElementById(id);
    const facultySelect = byId('faculty-select');
    const courseSelect = byId('course-select');
    const groupPicker = createGroupPicker(byId('schedule-group-picker'), { onSelect: openGroupSchedule });
    const weekSelect = byId('week-select');
    const dayButtons = [...document.querySelectorAll('.days-nav .day-btn')];
    const dayNames = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
    const roomBlacklist = new Set(['22', '32', '39', '17']);
    const collator = new Intl.Collator('ru', { numeric: true });
    const buildingCards = [...document.querySelectorAll('.building-card')];
    const featuredAddresses = new Map(buildingCards.map(card => [card.dataset.building, card.dataset.address]));
    // Адреса деканатов из справочника ГрГУ с актуальными контактами военного и физико-технического факультетов.
    const otherFacultyAddresses = new Map([
        ['пер. Доватора, 3/1', 'Факультет биологии и экологии, юридический факультет'],
        ['ул. Дзержинского, 28', 'Факультет искусств и дизайна'],
        ['ул. Захарова, 32', 'Педагогический факультет, факультет физической культуры'],
        ['ул. Курчатова, 1а', 'Инженерный факультет'],
        ['ул. Ленина, 32', 'Филологический факультет'],
        ['ул. Ольги Соломовой, 159ж', 'Военный факультет'],
        ['ул. Поповича, 50', 'Физико-технический факультет']
    ]);
    const buildingsByAddress = new Map([
        ...Array.from(featuredAddresses, ([code, address]) => [normalizeAddress(address), code]),
        ...Array.from(otherFacultyAddresses.keys(), address => [normalizeAddress(address), address])
    ]);
    let lessons = [];
    let groups = [];
    let status = 'Загрузка расписания…';
    let building = '';
    let section = 'buildings';
    let activeView = 'home-view';
    let viewRevision = 0;
    let restoringRevision = null;
    let day = 1;
    let selection = [];
    let scheduleTarget = '';
    const viewStorageKey = 'grsu-active-view';

    function show(view) {
        activeView = view;
        viewRevision++;
        document.querySelectorAll('.view-section').forEach(panel => {
            panel.classList.toggle('hidden', panel.id !== view);
        });
        byId('nav-map').classList.toggle(
            'hidden',
            section !== 'buildings' || building !== 'K1' || view === 'home-view'
        );
        byId('nav-map').classList.toggle('active-icon', view === 'map-view');
    }

    function openSection(next) {
        section = next;
        for (const name of ['buildings', 'groups']) {
            const button = byId(`section-${name}`);
            button.classList.toggle('active', section === name);
            button.setAttribute('aria-pressed', String(section === name));
        }
        groupPicker.clear();
        show(section === 'buildings' ? 'home-view' : 'groups-view');
    }

    byId('section-buildings').onclick = () => openSection('buildings');
    byId('section-groups').onclick = () => openSection('groups');
    byId('nav-home').onclick = event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        openSection('buildings');
        window.scrollTo(0, 0);
    };
    const floorSelect = byId('floor-select');
    const floorPlan = byId('floor-plan');
    const floorLink = byId('floor-link');
    const floorStatus = byId('floor-status');
    const mapContainer = byId('map-container');
    const mapZoom = byId('map-zoom');

    mapZoom.onclick = () => {
        const zoomed = mapContainer.classList.toggle('map-zoomed');
        mapZoom.setAttribute('aria-pressed', String(zoomed));
        mapZoom.textContent = zoomed ? 'Показать весь план' : 'Увеличить план';
        mapContainer.scrollLeft = 0;
    };

    function renderFloorPlan() {
        const floor = floorSelect.value;
        const path = `images/floor-${floor}.jpg`;
        mapRooms.forEach(marker => marker.classList.add('hidden'));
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
        window.scrollTo(0, 0);
    };
    byId('btn-back-rooms').onclick = () => openSection('buildings');
    byId('btn-back-schedule').onclick = () => {
        if (section === 'groups') groupPicker.clear();
        show(section === 'groups' ? 'groups-view' : 'rooms-view');
    };

    function openBuilding(name, label) {
        building = name;
        byId('rooms-title').textContent = `Аудитории — ${label}`;
        show('rooms-view');
        renderRooms();
    }

    const buildingSelect = byId('building-select');
    buildingSelect.onchange = () => {
        const option = buildingSelect.selectedOptions[0];
        if (option?.value) openBuilding(option.value, option.textContent);
        buildingSelect.value = '';
    };

    buildingCards.forEach(card => {
        const name = card.querySelector('.building-name').textContent;
        const { building: code, address } = card.dataset;
        card.onclick = () => openBuilding(code, `${name} (${address})`);
    });

    function renderRooms() {
        const container = byId('rooms-container');
        const rooms = [...new Set(lessons.filter(item => item.building === building)
            .map(item => String(item.room ?? '')))]
            .filter(name => /\d/.test(name) && !roomBlacklist.has(name))
            .sort(collator.compare);
        container.replaceChildren();
        if (!rooms.length) container.textContent = status || 'Нет аудиторий с расписанием.';
        for (const name of rooms) {
            const card = document.createElement('button');
            card.type = 'button';
            card.className = 'room-card';
            card.textContent = `Ауд. ${name}`;
            card.onclick = () => openRoomSchedule(name);
            container.append(card);
        }
    }

    function openRoomSchedule(name, rememberedDate) {
        const records = lessons.filter(item => item.building === building && String(item.room) === name);
        if (!records.length) return;
        openSchedule(`Аудитория ${name} · ${featuredAddresses.get(building) ?? building}`,
            records, name, rememberedDate);
    }

    function baseGroup(name) {
        return String(name ?? '').split('(')[0].trim();
    }

    function fillSelect(select, placeholder, entries) {
        select.replaceChildren(new Option(placeholder, ''), ...entries.map(
            ([value, label]) => new Option(label, value)
        ));
    }

    function normalizeAddress(value) {
        return String(value ?? '').trim().toLowerCase()
            .replace(/^(?:(?:ул|пер)\.\s*|(?:улица|переулок|ул|пер)\s+)/u, '')
            .replace(/[\s,]+/g, '')
            .replace(/(\d)a$/u, '$1а');
    }

    const buildingOptions = Array.from(otherFacultyAddresses, ([address, name]) =>
        [address, `${name} (${address})`]
    ).sort((a, b) => collator.compare(a[1], b[1]));
    fillSelect(buildingSelect, 'Выберите адрес', buildingOptions);
    byId('other-buildings').classList.remove('hidden');

    function renderGroupOptions() {
        const available = groups.filter(group =>
            (!facultySelect.value || group.faculty === facultySelect.value)
            && (!courseSelect.value || String(group.course ?? 'unknown') === courseSelect.value)
        );
        const titleCounts = new Map();
        for (const { title } of available) {
            titleCounts.set(title, (titleCounts.get(title) ?? 0) + 1);
        }
        groupPicker.setOptions(available.map(group => ({
            value: String(group.id),
            label: titleCounts.get(group.title) > 1
                ? [group.title, group.faculty, group.department, `№ ${group.id}`].filter(Boolean).join(' · ')
                : group.title
        })));
    }

    facultySelect.onchange = renderGroupOptions;
    courseSelect.onchange = renderGroupOptions;

    function openGroupSchedule(groupId, rememberedDate) {
        const group = groups.find(item => String(item.id) === groupId);
        if (!group) return;
        openSchedule(`Расписание — ${group.title}`, lessons.filter(item =>
            item.group_id == null ? baseGroup(item.group) === group.title : String(item.group_id) === String(group.id)
        ), groupId, rememberedDate);
    }

    function parseDate(value) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(value ?? '')) return new Date(`${value}T00:00:00Z`);
        const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(value ?? '');
        return match ? new Date(`${match[3]}-${match[2]}-${match[1]}T00:00:00Z`) : null;
    }

    function offsetDate(date, days) {
        return new Date(date.getTime() + days * 86400000);
    }

    const iso = date => date.toISOString().slice(0, 10);
    const formatDate = new Intl.DateTimeFormat('ru', { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' });
    const shortDate = new Intl.DateTimeFormat('ru', { timeZone: 'UTC', day: '2-digit', month: '2-digit' });

    function weekOf(item) {
        const date = parseDate(item.date_iso || item.date);
        return date && !Number.isNaN(+date) ? iso(offsetDate(date, -((date.getUTCDay() + 6) % 7))) : '';
    }

    function openSchedule(title, records, target, rememberedDate) {
        selection = records;
        scheduleTarget = target;
        byId('schedule-title').textContent = title;
        byId('btn-back-schedule').textContent = section === 'groups' ? 'Назад к выбору группы' : 'Назад к аудиториям';
        const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Minsk' }).format(new Date());
        const currentWeek = weekOf({ date_iso: today });
        const nextWeek = iso(offsetDate(parseDate(currentWeek), 7));
        const weeksWithLessons = [...new Set(records.map(weekOf).filter(Boolean))].sort();
        const keys = [...new Set([currentWeek, nextWeek, ...weeksWithLessons])].sort();
        const entries = keys.map(key => {
            const monday = parseDate(key);
            return [key, `${formatDate.format(monday)} – ${formatDate.format(offsetDate(monday, 5))}`];
        });
        if (records.some(item => !weekOf(item))) entries.push(['', 'Записи без даты']);
        weekSelect.replaceChildren(...entries.map(([key, label]) => new Option(label, key)));
        weekSelect.value = weeksWithLessons.includes(currentWeek)
            ? currentWeek
            : weeksWithLessons.find(key => key > currentWeek) ?? weeksWithLessons.at(-1) ?? currentWeek;
        show('schedule-view');
        if (rememberedDate && entries.some(([key]) => key === rememberedDate.week)) {
            weekSelect.value = rememberedDate.week;
            if (Number.isInteger(rememberedDate.day) && dayNames[rememberedDate.day - 1]) {
                day = rememberedDate.day;
                renderSchedule();
                return;
            }
        }
        pickDay();
    }

    function weekLessons() {
        return selection.filter(item => weekOf(item) === weekSelect.value);
    }

    function pickDay() {
        const available = weekLessons().map(item => Number(item.day)).filter(number => number >= 1 && number <= 6);
        day = available.length ? Math.min(...available) : 1;
        renderSchedule();
    }

    dayButtons.forEach(button => {
        button.onclick = () => {
            day = Number(button.dataset.day);
            renderSchedule();
        };
    });
    weekSelect.onchange = pickDay;

    function renderSchedule() {
        const monday = parseDate(weekSelect.value);
        for (const [index, button] of dayButtons.entries()) {
            button.textContent = dayNames[index];
            button.classList.toggle('active', day === index + 1);
            button.setAttribute('aria-pressed', String(day === index + 1));
            if (monday) {
                const label = document.createElement('span');
                label.className = 'date-label';
                label.textContent = shortDate.format(offsetDate(monday, index));
                button.append(label);
            }
        }
        const container = byId('schedule-container');
        const records = weekLessons().filter(item => Number(item.day) === day)
            .sort((a, b) => collator.compare(a.time, b.time));
        container.replaceChildren();
        if (!records.length) container.textContent = 'На этот день пары не опубликованы.';
        for (const item of records) {
            const card = document.createElement('article');
            card.className = 'schedule-card';
            const time = document.createElement('div');
            time.className = 'schedule-time';
            time.textContent = [item.time, item.date].filter(Boolean).join(' · ');
            const info = document.createElement('div');
            const subject = document.createElement('h3');
            subject.textContent = item.subject;
            const details = document.createElement('p');
            details.textContent = [item.address || item.building, item.room && `Ауд. ${item.room}`, item.teacher,
                section === 'buildings' ? item.group : item.subgroup].filter(Boolean).join(' · ');
            info.append(subject, details);
            card.append(time, info);
            container.append(card);
        }
    }

    async function loadData() {
        byId('groups-status').textContent = status;
        fillSelect(facultySelect, 'Все факультеты', []);
        fillSelect(courseSelect, 'Все курсы', []);
        try {
            const response = await fetch('/api/schedule', { cache: 'no-cache' });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const snapshot = await response.json();
            lessons = Array.isArray(snapshot) ? snapshot : snapshot.lessons;
            if (!Array.isArray(lessons)) throw new Error('Неверный формат расписания');

            lessons = lessons.map(lesson => {
                const location = buildingsByAddress.get(normalizeAddress(lesson.address))
                    ?? buildingsByAddress.get(normalizeAddress(lesson.building))
                    ?? lesson.building;
                if (location === lesson.building) return lesson;
                return {
                    ...lesson,
                    address: lesson.address || lesson.building,
                    building: location
                };
            });
            groups = Array.isArray(snapshot.groups) ? snapshot.groups : [...new Map(lessons
                .filter(item => baseGroup(item.group))
                .map(item => {
                    const title = baseGroup(item.group);
                    const id = item.group_id ?? title;
                    return [id, { id, title, course: item.course }];
                })).values()];
            let latestLessonDate = null;
            for (const lesson of lessons) {
                const date = parseDate(lesson.date_iso) ?? parseDate(lesson.date);
                if (date && !Number.isNaN(+date) && (!latestLessonDate || date > latestLessonDate)) {
                    latestLessonDate = date;
                }
            }
            const scheduleDate = latestLessonDate ?? new Date();
            const academicYear = scheduleDate.getUTCFullYear() - (scheduleDate.getUTCMonth() < 8 ? 1 : 0);
            groups = groups.map(group => {
                const fromApi = Number(group.course);
                if (Number.isInteger(fromApi) && fromApi > 0) return { ...group, course: fromApi };
                const match = /-(\d{2})\d$/.exec(group.title.trim());
                const inferredCourse = match ? academicYear - 2000 - Number(match[1]) + 1 : 0;
                return { ...group, course: inferredCourse >= 1 && inferredCourse <= 6 ? inferredCourse : null };
            });
            groups.sort((a, b) => collator.compare(a.title, b.title));
            const faculties = [...new Set(groups.map(group => group.faculty).filter(Boolean))].sort(collator.compare);
            fillSelect(facultySelect, 'Все факультеты', faculties.map(faculty => [faculty, faculty]));
            facultySelect.disabled = !faculties.length;
            const courses = [...new Set(groups.map(group => group.course ?? 'unknown'))].sort(collator.compare);
            fillSelect(courseSelect, 'Все курсы', courses.map(course => [
                course, course === 'unknown' ? 'Курс не указан' : `${course} курс`
            ]));
            courseSelect.disabled = !courses.length;
            renderGroupOptions();
            if (snapshot.updated_at) {
                const updatedAt = new Date(snapshot.updated_at);
                if (!Number.isNaN(+updatedAt)) {
                    const time = byId('schedule-updated-at');
                    time.dateTime = updatedAt.toISOString();
                    time.textContent = new Intl.DateTimeFormat('ru-BY', {
                        dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Minsk'
                    }).format(updatedAt);
                    byId('schedule-update').hidden = false;
                }
            }
            status = '';
        } catch (error) {
            console.error(error);
            groupPicker.setOptions([], 'Расписание недоступно');
            status = 'Не удалось загрузить расписание.';
        }
        byId('groups-status').textContent = status || (groups.length ? '' : 'Группы не найдены.');
        if (activeView === 'rooms-view') renderRooms();
    }

    const scheduleReady = loadData();

    const roomDialog = byId('room-now-dialog');
    const roomStatus = byId('room-now-status');
    const roomRecords = byId('room-now-lessons');
    const minskClock = new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Europe/Minsk',
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    });

    const secondFloorRooms = {
        '210': [409, 916, 451, 1003],
        '211': [358, 916, 399, 1003],
        '213': [251, 916, 298, 1003],
        '214': [80, 916, 240, 1003],
        '218': [469, 812, 503, 857],
        '218а': [556, 812, 588, 857],
        '220': [640, 692, 720, 801],
        '221': [640, 646, 720, 682],
        '226': [827, 100, 1044, 301],
        '227': [774, 364, 837, 446]
    };

    const firstFloorRooms = {
        '106': [485, 881, 520, 970],
        '108': [385, 881, 425, 970],
        '109': [297, 881, 374, 970],
        '114': [77, 755, 358, 822],
        '120': [779, 683, 841, 773],
        '122': [779, 589, 841, 630],
        '125': [779, 475, 841, 580]
    };

    const thirdFloorRooms = {
        '321': [80, 890, 156, 977],
        '318': [212, 890, 279, 977],
        '317': [336, 890, 374, 977],
        '316': [424, 890, 466, 977],
        '315': [474, 890, 515, 977],
        '333': [668, 576, 732, 616],
        '332': [668, 628, 732, 656],
        '331': [668, 668, 732, 724],
        '337': [787, 608, 852, 648],
        '338': [787, 660, 852, 699]
    };

    const fourthFloorRooms = {
        '413': [386, 198, 465, 367],
        '415': [477, 198, 653, 367],
        '416': [665, 198, 834, 367],
        '417': [846, 198, 1103, 367],
        '418': [1115, 198, 1284, 367],
        '412': [580, 454, 739, 612],
        '410': [751, 454, 838, 612],
        '409': [1122, 454, 1288, 612],
        '408': [1300, 454, 1501, 612]
    };

    const floorLayouts = {
        '1': { rooms: firstFloorRooms, walls: [63, 55, 1160, 1182] },
        '2': { rooms: secondFloorRooms, walls: [69, 89.5, 1155.5, 1123] },
        '3': { rooms: thirdFloorRooms, walls: [69, 95.5, 1169.5, 1121] },
        '4': { rooms: fourthFloorRooms, walls: [179, 92.5, 1945.5, 686] }
    };

    const floorCanvas = floorPlan.closest('.floor-canvas');
    const mapRooms = [];
    for (const [floor, { rooms }] of Object.entries(floorLayouts)) {
        for (const number of Object.keys(rooms)) {
            const marker = document.createElement('button');
            marker.type = 'button';
            marker.className = 'map-room hidden';
            marker.dataset.floor = floor;
            marker.dataset.room = number;
            marker.textContent = number;
            marker.setAttribute('aria-label', `Аудитория ${number}. Пара сейчас`);
            marker.setAttribute('aria-haspopup', 'dialog');
            floorCanvas.append(marker);
            mapRooms.push(marker);
        }
    }

    function alignFloorRooms() {
        const floor = floorSelect.value;
        const layout = floorLayouts[floor];
        if (!layout) return;

        const { rooms, walls: [refLeft, refTop, refRight, refBottom] } = layout;

        const size = floor === '3' || floor === '4' ? 1024 : 512;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.drawImage(floorPlan, 0, 0, size, size);
        const pixels = ctx.getImageData(0, 0, size, size).data;
        let left = size;
        let top = size;
        let right = 0;
        let bottom = 0;

        // Тёмные стены задают границы схемы даже у обрезанной картинки.
        for (let y = 4; y < size - 4; y++) {
            for (let x = 4; x < size - 4; x++) {
                // На старых схемах заголовок находится слева над зданием.
                if (floor !== '2' && x < size / 3 && y < size / 5) continue;

                const i = (y * size + x) * 4;
                if (pixels[i + 3] < 128 || pixels[i] >= 65 ||
                    pixels[i + 1] >= 80 || pixels[i + 2] >= 100) continue;

                left = Math.min(left, x);
                top = Math.min(top, y);
                right = Math.max(right, x + 1);
                bottom = Math.max(bottom, y + 1);
            }
        }

        if (right <= left || bottom <= top) return;

        const xScale = (right - left) / (refRight - refLeft);
        const yScale = (bottom - top) / (refBottom - refTop);
        const percent = value => `${100 * value / size}%`;

        mapRooms.forEach(marker => {
            const bounds = rooms[marker.dataset.room];
            if (marker.dataset.floor !== floor || !bounds) return;

            const [x1, y1, x2, y2] = bounds;
            marker.style.setProperty('--room-x', percent(left + ((x1 + x2) / 2 - refLeft) * xScale));
            marker.style.setProperty('--room-y', percent(top + ((y1 + y2) / 2 - refTop) * yScale));
            marker.style.setProperty('--room-w', percent((x2 - x1) * xScale));
            marker.style.setProperty('--room-h', percent((y2 - y1) * yScale));
            marker.classList.remove('hidden');
        });
    }

    floorPlan.addEventListener('load', alignFloorRooms);

    function timeInMinutes(value) {
        const [hours, minutes] = value.split(':').map(Number);
        return hours * 60 + minutes;
    }

    function normalizeMapRoom(value) {
        return String(value ?? '')
            .replace(/\s*\([^)]*\)\s*$/, '')
            .trim()
            .toLowerCase()
            .replace(/^(\d+)\s*[-‐‑–—]?\s*[aа]$/u, '$1а');
    }

    async function showCurrentRoomLesson(roomNumber) {
        const roomKey = normalizeMapRoom(roomNumber);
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

        const parts = Object.fromEntries(minskClock.formatToParts(new Date())
            .map(part => [part.type, part.value]));
        const today = `${parts.year}-${parts.month}-${parts.day}`;
        const time = `${parts.hour}:${parts.minute}`;
        const now = timeInMinutes(time);

        const todayInK1 = lessons.filter(lesson => {
            if (lesson.building !== 'K1') return false;
            const date = parseDate(lesson.date_iso) ?? parseDate(lesson.date);
            return date && !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === today;
        });

        const current = todayInK1.filter(lesson => {
            if (normalizeMapRoom(lesson.room) !== roomKey) return false;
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
            details.textContent = [lesson.time, lesson.teacher, lesson.group].filter(Boolean).join(' · ');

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
                <form method="dialog"><button class="icon-btn" aria-label="Закрыть">×</button></form>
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
                           placeholder="Например, алгебра, Иванов или 122" required>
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
            .replace(/^(?:ауд(?:итория)?|каб(?:инет)?)\.?\s*/, '').replace(/^№\s*/, '');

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
                    time.textContent = [lesson.date || lesson.date_iso, lesson.time].filter(Boolean).join(' · ');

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
        if (!matches.length) throw new Error(`Группа «${groupName}» не найдена в расписании.`);

        if (matches.length > 1) {
            matches = matches.filter(group =>
                (!student.course || Number(group.course) === Number(student.course)) &&
                (!student.faculty || group.faculty === student.faculty)
            );

            if (matches.length !== 1) {
                throw new Error('Есть группы с одинаковым названием. Выбери свою в разделе «Расписание групп».');
            }
        }

        const group = matches[0];
        openSection('groups');
        facultySelect.value = group.faculty ?? '';
        courseSelect.value = String(group.course ?? 'unknown');
        renderGroupOptions();
        openGroupSchedule(String(group.id));
    };

    window.addEventListener('pagehide', () => {
        if (restoringRevision === viewRevision) return;
        try {
            sessionStorage.setItem(viewStorageKey, JSON.stringify({
                view: activeView,
                section,
                building,
                faculty: facultySelect.value,
                course: courseSelect.value,
                target: scheduleTarget,
                week: weekSelect.value,
                day,
                floor: floorSelect.value,
                zoomed: mapContainer.classList.contains('map-zoomed')
            }));
        } catch {
            // Сайт остаётся доступен, если хранилище вкладки отключено.
        }
    });

    async function restoreView() {
        if (performance.getEntriesByType('navigation')[0]?.type !== 'reload') return;

        let saved;
        try {
            saved = JSON.parse(sessionStorage.getItem(viewStorageKey));
        } catch {
            return;
        }
        if (!saved) return;

        const showSchedule = saved.view === 'schedule-view';
        if (saved.view === 'map-view' || saved.view === 'rooms-view' || (showSchedule && saved.section === 'buildings')) {
            const card = buildingCards.find(item => item.dataset.building === saved.building);
            const other = buildingOptions.find(([address]) => address === saved.building);
            if (card) card.click();
            else if (other) openBuilding(...other);
            else return;

            if (saved.view === 'map-view' && building === 'K1') {
                if (Object.hasOwn(floorLayouts, saved.floor)) floorSelect.value = saved.floor;
                if (saved.zoomed) mapZoom.click();
                byId('nav-map').click();
            }
        } else if (saved.section === 'groups') {
            openSection('groups');
        }

        restoringRevision = viewRevision;
        try {
            await scheduleReady;
            if (restoringRevision !== viewRevision) return;

            facultySelect.value = [...facultySelect.options].some(option => option.value === saved.faculty) ? saved.faculty : '';
            courseSelect.value = [...courseSelect.options].some(option => option.value === saved.course) ? saved.course : '';
            renderGroupOptions();
            if (showSchedule && saved.target) {
                if (saved.section === 'groups') openGroupSchedule(saved.target, saved);
                else openRoomSchedule(saved.target, saved);
            }
        } finally {
            restoringRevision = null;
        }
    }

    restoreView();
});
