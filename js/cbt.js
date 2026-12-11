let activePackage = null;
let activeAttempt = null;
let examQuestions = [];
let participantAnswers = {}; // { question_id: { selected: [], flagged: false } }
let currentQuestionIdx = 0;
let timerInterval = null;
let cbtFontSize = 16;

async function loadParticipantDashboard() {
    document.getElementById('dash-student-name').textContent = currentProfile.full_name;
    document.getElementById('dash-student-meta').textContent = `NISN: ${currentProfile.nisn || '-'} | Kelas ${currentProfile.class || '-'}`;
    document.getElementById('card-student-name').textContent = currentProfile.full_name;
    document.getElementById('card-student-nisn').textContent = `${currentProfile.nisn || '-'} (${currentProfile.username})`;
    document.getElementById('card-student-school').textContent = currentProfile.school || '-';
    document.getElementById('card-student-class').textContent = currentProfile.class || '-';

    showLoader('Memuat paket try out...');
    const { data: packages } = await sb.from('exam_packages').select('*').eq('is_active', true).order('created_at', { ascending: false });
    const { data: attempts } = await sb.from('exam_attempts').select('*, exam_packages(package_name, show_results, show_explanations), exam_results(*)').eq('participant_id', currentProfile.id).order('started_at', { ascending: false });

    // Cek apakah ada sesi ujian yang terputus (in_progress)
    const ongoing = attempts?.find(a => a.status === 'in_progress');
    if (ongoing) {
        hideLoader();
        const pkg = packages?.find(p => p.id === ongoing.exam_id);
        if (pkg) {
            await resumeExamSession(pkg, ongoing);
            return;
        }
    }

    // Render daftar paket ujian
    const pkgContainer = document.getElementById('participant-packages-list');
    pkgContainer.innerHTML = '';
    (packages || []).forEach(pkg => {
        const userAttempts = (attempts || []).filter(a => a.exam_id === pkg.id && a.status === 'completed');
        const canTake = userAttempts.length < (pkg.max_attempts || 1);

        pkgContainer.innerHTML += `
            <div class="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex flex-col justify-between gap-4">
                <div>
                    <span class="text-xs font-bold px-2.5 py-1 rounded-full ${canTake ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-500'}">
                        ${canTake ? 'Tersedia' : 'Sudah Dikerjakan'}
                    </span>
                    <h3 class="font-extrabold text-lg text-slate-900 mt-2">${pkg.package_name}</h3>
                    <p class="text-xs text-slate-500 mt-1">Durasi: <strong>${pkg.duration} Menit</strong></p>
                </div>
                <div>
                    ${canTake 
                        ? `<button onclick='prepareExamInstructions(${JSON.stringify(pkg)})' class="w-full bg-blue-700 hover:bg-blue-800 text-white font-bold py-2.5 rounded-xl text-sm transition">MULAI UJIAN</button>`
                        : `<button disabled class="w-full bg-slate-200 text-slate-500 font-bold py-2.5 rounded-xl text-sm cursor-not-allowed">SELESAI DIKERJAKAN</button>`
                    }
                </div>
            </div>
        `;
    });

    // Render riwayat ujian
    const histBody = document.getElementById('participant-history-body');
    histBody.innerHTML = '';
    (attempts || []).filter(a => a.status === 'completed').forEach(att => {
        const res = att.exam_results?.[0] || att.exam_results;
        const canSeeScore = att.exam_packages?.show_results;
        histBody.innerHTML += `
            <tr>
                <td class="p-3.5 font-bold">${att.exam_packages?.package_name || '-'}</td>
                <td class="p-3.5 text-xs text-slate-500">${new Date(att.started_at).toLocaleString('id-ID')}</td>
                <td class="p-3.5"><span class="bg-emerald-100 text-emerald-700 text-xs font-bold px-2.5 py-1 rounded-full">Selesai</span></td>
                <td class="p-3.5 font-black text-blue-700">${canSeeScore ? (res?.final_score ?? att.total_score) : 'Menunggu Rilis'}</td>
                <td class="p-3.5 text-right">
                    ${canSeeScore ? `<button onclick="openResultPage('${att.id}')" class="bg-blue-50 text-blue-700 hover:bg-blue-100 font-bold text-xs px-3 py-1.5 rounded-lg">Lihat Hasil</button>` : '-'}
                </td>
            </tr>
        `;
    });
    hideLoader();
}

async function prepareExamInstructions(pkg) {
    activePackage = pkg;
    showLoader('Menyiapkan paket soal...');
    const { count } = await sb.from('exam_questions').select('*', { count: 'exact', head: true }).eq('exam_id', pkg.id);
    hideLoader();

    document.getElementById('inst-package-name').textContent = pkg.package_name;
    document.getElementById('inst-student-name').textContent = currentProfile.full_name;
    document.getElementById('inst-student-nisn').textContent = currentProfile.nisn || '-';
    document.getElementById('inst-question-count').textContent = `${count || 0} Soal`;
    document.getElementById('inst-duration').textContent = `${pkg.duration} Menit`;

    document.getElementById('btn-confirm-start-exam').onclick = () => startNewExamSession(pkg);
    showView('view-exam-instructions');
}

async function startNewExamSession(pkg) {
    showLoader('Memulai sesi ujian...');
    const { data: attempt, error } = await sb.from('exam_attempts').insert({
        exam_id: pkg.id,
        participant_id: currentProfile.id,
        status: 'in_progress'
    }).select().single();

    if (error) {
        hideLoader();
        alert('Gagal memulai ujian: ' + error.message);
        return;
    }
    await resumeExamSession(pkg, attempt);
}

async function resumeExamSession(pkg, attempt) {
    activePackage = pkg;
    activeAttempt = attempt;
    showLoader('Memuat soal dan memulihkan jawaban...');

    // Ambil soal dari View aman (tanpa kunci jawaban)
    const { data: questions } = await sb.from('safe_exam_questions').select('*').eq('exam_id', pkg.id).order('question_order');
    const qIds = (questions || []).map(q => q.question_id);
    const { data: options } = await sb.from('safe_question_options').select('*').in('question_id', qIds).order('option_label');

    examQuestions = (questions || []).map(q => ({
        ...q,
        options: (options || []).filter(o => o.question_id === q.question_id)
    }));

    if (pkg.randomize_questions) {
        examQuestions.sort(() => Math.random() - 0.5);
    }

    // Pulihkan jawaban tersimpan dari database
    const { data: savedAns } = await sb.from('participant_answers').select('*').eq('attempt_id', attempt.id);
    participantAnswers = {};
    (savedAns || []).forEach(item => {
        participantAnswers[item.question_id] = {
            selected: item.selected_answers || [],
            flagged: item.is_flagged || false
        };
    });

    document.getElementById('cbt-exam-title').textContent = pkg.package_name;
    document.getElementById('cbt-student-info').textContent = `${currentProfile.full_name} (${currentProfile.nisn || currentProfile.username})`;

    hideLoader();
    showView('view-cbt-room');
    startExamTimer(attempt.started_at, pkg.duration);
    renderNumberGrid();
    renderQuestion(0);
}

function startExamTimer(startedAtIso, durationMinutes) {
    clearInterval(timerInterval);
    const endTimeMs = new Date(startedAtIso).getTime() + durationMinutes * 60 * 1000;

    timerInterval = setInterval(() => {
        const remainingMs = endTimeMs - Date.now();
        if (remainingMs <= 0) {
            clearInterval(timerInterval);
            document.getElementById('cbt-timer-display').textContent = '00:00:00';
            alert('Waktu ujian telah habis! Jawaban Anda akan dikirimkan otomatis.');
            finalizeExamSubmission();
            return;
        }
        const totalSec = Math.floor(remainingMs / 1000);
        const h = String(Math.floor(totalSec / 3600)).padStart(2, '0');
        const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
        const s = String(totalSec % 60).padStart(2, '0');
        document.getElementById('cbt-timer-display').textContent = `${h}:${m}:${s}`;
    }, 1000);
}

function renderQuestion(idx) {
    currentQuestionIdx = idx;
    const q = examQuestions[idx];
    if (!q) return;

    document.getElementById('cbt-current-number').textContent = idx + 1;
    const typeLabels = {
        'PG': 'Pilihan Ganda',
        'PGK_MCMA': 'Pilihan Ganda Kompleks (Pilih Lebih dari Satu)',
        'PGK_KATEGORI': 'Pilihan Ganda Kompleks Kategori (Benar / Salah)'
    };
    document.getElementById('cbt-question-type-badge').textContent = typeLabels[q.question_type] || q.question_type;

    // Teks Bacaan
    const readingBox = document.getElementById('cbt-reading-box');
    if (q.reading_text) {
        readingBox.textContent = q.reading_text;
        readingBox.classList.remove('hidden');
    } else {
        readingBox.classList.add('hidden');
    }

    // Gambar Ilustrasi
    const imgBox = document.getElementById('cbt-image-box');
    if (q.image_url) {
        document.getElementById('cbt-question-image').src = q.image_url;
        imgBox.classList.remove('hidden');
    } else {
        imgBox.classList.add('hidden');
    }

    document.getElementById('cbt-question-text').textContent = q.question_text;

    // Render Opsi Jawaban
    const optContainer = document.getElementById('cbt-options-container');
    optContainer.innerHTML = '';
    const currentAns = participantAnswers[q.question_id]?.selected || [];

    if (q.question_type === 'PG') {
        q.options.forEach(opt => {
            const isChecked = currentAns[0] === opt.id;
            optContainer.innerHTML += `
                <label onclick="selectSingleOption('${q.question_id}', '${opt.id}')" 
                    class="flex items-start gap-3 p-3.5 rounded-xl border-2 cursor-pointer transition ${isChecked ? 'border-blue-600 bg-blue-50' : 'border-slate-200 hover:bg-slate-50'}">
                    <span class="w-8 h-8 rounded-full flex items-center justify-center font-extrabold text-sm shrink-0 ${isChecked ? 'bg-blue-700 text-white' : 'bg-slate-200 text-slate-700'}">
                        ${opt.option_label}
                    </span>
                    <div class="flex-1 pt-1">
                        <p>${opt.option_text}</p>
                        ${opt.image_url ? `<img src="${opt.image_url}" onclick="event.stopPropagation(); zoomImage(this.src)" class="mt-2 max-h-36 rounded-lg border">` : ''}
                    </div>
                </label>
            `;
        });
    } else if (q.question_type === 'PGK_MCMA') {
        q.options.forEach(opt => {
            const isChecked = Array.isArray(currentAns) && currentAns.includes(opt.id);
            optContainer.innerHTML += `
                <label onclick="toggleMultiOption('${q.question_id}', '${opt.id}')" 
                    class="flex items-start gap-3 p-3.5 rounded-xl border-2 cursor-pointer transition ${isChecked ? 'border-blue-600 bg-blue-50' : 'border-slate-200 hover:bg-slate-50'}">
                    <input type="checkbox" ${isChecked ? 'checked' : ''} class="w-5 h-5 mt-1 accent-blue-700 pointer-events-none">
                    <div class="flex-1">
                        <p>${opt.option_text}</p>
                        ${opt.image_url ? `<img src="${opt.image_url}" class="mt-2 max-h-36 rounded-lg border">` : ''}
                    </div>
                </label>
            `;
        });
    } else if (q.question_type === 'PGK_KATEGORI') {
        const mapAns = (typeof currentAns === 'object' && !Array.isArray(currentAns)) ? currentAns : {};
        let rows = q.options.map(opt => `
            <tr class="border-b">
                <td class="p-3">${opt.option_text}</td>
                <td class="p-3 text-center">
                    <input type="radio" name="cat_${opt.id}" ${mapAns[opt.id] === 'Benar' ? 'checked' : ''} 
                        onchange="setCategoryOption('${q.question_id}', '${opt.id}', 'Benar')" class="w-5 h-5 accent-blue-700 cursor-pointer">
                </td>
                <td class="p-3 text-center">
                    <input type="radio" name="cat_${opt.id}" ${mapAns[opt.id] === 'Salah' ? 'checked' : ''} 
                        onchange="setCategoryOption('${q.question_id}', '${opt.id}', 'Salah')" class="w-5 h-5 accent-blue-700 cursor-pointer">
                </td>
            </tr>
        `).join('');
        optContainer.innerHTML = `
            <table class="w-full border rounded-xl overflow-hidden text-sm">
                <thead class="bg-slate-100 font-bold">
                    <tr><th class="p-3 text-left">Pernyataan</th><th class="p-3 text-center w-24">Benar</th><th class="p-3 text-center w-24">Salah</th></tr>
                </thead>
                <tbody>${rows}</tbody>
            </table>
        `;
    }

    // Status tombol navigasi & ragu-ragu
    document.getElementById('btn-cbt-prev').disabled = idx === 0;
    document.getElementById('btn-cbt-next').textContent = idx === examQuestions.length - 1 ? 'CEK SELESAI' : 'LANJUT →';
    const isFlagged = participantAnswers[q.question_id]?.flagged || false;
    document.getElementById('checkbox-cbt-flag').checked = isFlagged;

    renderNumberGrid();
}

async function selectSingleOption(questionId, optionId) {
    const prevFlag = participantAnswers[questionId]?.flagged || false;
    participantAnswers[questionId] = { selected: [optionId], flagged: prevFlag };
    renderQuestion(currentQuestionIdx);
    await autoSaveAnswer(questionId);
}

async function toggleMultiOption(questionId, optionId) {
    const prev = participantAnswers[questionId] || { selected: [], flagged: false };
    const set = new Set(Array.isArray(prev.selected) ? prev.selected : []);
    if (set.has(optionId)) set.delete(optionId); else set.add(optionId);
    participantAnswers[questionId] = { selected: Array.from(set), flagged: prev.flagged };
    renderQuestion(currentQuestionIdx);
    await autoSaveAnswer(questionId);
}

async function setCategoryOption(questionId, optionId, val) {
    const prev = participantAnswers[questionId] || { selected: {}, flagged: false };
    const obj = (typeof prev.selected === 'object' && !Array.isArray(prev.selected)) ? { ...prev.selected } : {};
    obj[optionId] = val;
    participantAnswers[questionId] = { selected: obj, flagged: prev.flagged };
    renderNumberGrid();
    await autoSaveAnswer(questionId);
}

async function toggleFlagQuestion() {
    const q = examQuestions[currentQuestionIdx];
    const prev = participantAnswers[q.question_id] || { selected: [], flagged: false };
    participantAnswers[q.question_id] = { selected: prev.selected, flagged: !prev.flagged };
    renderQuestion(currentQuestionIdx);
    await autoSaveAnswer(q.question_id);
}

async function autoSaveAnswer(questionId) {
    const indicator = document.getElementById('cbt-save-indicator');
    indicator.textContent = '↻ Menyimpan...';
    indicator.className = 'text-xs font-semibold text-amber-600';

    const state = participantAnswers[questionId] || { selected: [], flagged: false };
    await sb.from('participant_answers').upsert({
        attempt_id: activeAttempt.id,
        question_id: questionId,
        selected_answers: state.selected,
        is_flagged: state.flagged,
        answered_at: new Date().toISOString()
    }, { onConflict: 'attempt_id,question_id' });

    indicator.textContent = '● Tersimpan otomatis';
    indicator.className = 'text-xs font-semibold text-emerald-600';
}

function renderNumberGrid() {
    const grid = document.getElementById('cbt-number-grid');
    grid.innerHTML = '';
    examQuestions.forEach((q, idx) => {
        const ans = participantAnswers[q.question_id];
        const hasAnswer = ans && (
            (Array.isArray(ans.selected) && ans.selected.length > 0) ||
            (!Array.isArray(ans.selected) && typeof ans.selected === 'object' && Object.keys(ans.selected).length > 0)
        );
        const isFlagged = ans?.flagged;

        let colorClass = 'bg-slate-200 text-slate-700 border-slate-400'; // Abu-abu: belum dijawab
        if (hasAnswer && isFlagged) colorClass = 'bg-indigo-600 text-white ring-2 ring-amber-400 border-indigo-700';
        else if (isFlagged) colorClass = 'bg-amber-400 text-amber-950 border-amber-500';
        else if (hasAnswer) colorClass = 'bg-emerald-600 text-white border-emerald-700';

        const activeRing = idx === currentQuestionIdx ? 'scale-105 ring-2 ring-blue-600 font-black' : '';

        grid.innerHTML += `
            <button onclick="renderQuestion(${idx})" class="h-10 rounded-lg border font-bold text-xs transition ${colorClass} ${activeRing}">
                ${idx + 1}
            </button>
        `;
    });
}

function navigateQuestion(step) {
    const nextIdx = currentQuestionIdx + step;
    if (nextIdx >= 0 && nextIdx < examQuestions.length) {
        renderQuestion(nextIdx);
    } else if (nextIdx >= examQuestions.length) {
        openFinishConfirmModal();
    }
}

function toggleQuestionDrawer() {
    document.getElementById('cbt-number-panel').classList.toggle('mobile-open');
}

function changeCbtFontSize(delta) {
    cbtFontSize = Math.min(22, Math.max(14, cbtFontSize + delta));
    document.getElementById('cbt-question-container').style.fontSize = `${cbtFontSize}px`;
}

function openFinishConfirmModal() {
    let answered = 0, flagged = 0;
    examQuestions.forEach(q => {
        const ans = participantAnswers[q.question_id];
        const hasAns = ans && ((Array.isArray(ans.selected) && ans.selected.length > 0) || (!Array.isArray(ans.selected) && Object.keys(ans.selected || {}).length > 0));
        if (hasAns) answered++;
        if (ans?.flagged) flagged++;
    });
    document.getElementById('summary-answered').textContent = `${answered} Soal`;
    document.getElementById('summary-unanswered').textContent = `${examQuestions.length - answered} Soal`;
    document.getElementById('summary-flagged').textContent = `${flagged} Soal`;
    document.getElementById('modal-confirm-finish').classList.remove('hidden');
    document.getElementById('modal-confirm-finish').classList.add('flex');
}

async function finalizeExamSubmission() {
    clearInterval(timerInterval);
    document.getElementById('modal-confirm-finish').classList.add('hidden');
    showLoader('Menghitung nilai ujian secara otomatis...');

    // Panggil fungsi backend PostgreSQL untuk penilaian aman
    const { data, error } = await sb.rpc('submit_and_grade_exam', { p_attempt_id: activeAttempt.id });
    hideLoader();

    if (error) {
        alert('Terjadi kendala saat submit: ' + error.message);
        return;
    }

    if (activePackage.show_results) {
        await openResultPage(activeAttempt.id);
    } else {
        alert('Ujian selesai! Nilai akan diumumkan oleh Admin.');
        showView('view-participant-dashboard');
        loadParticipantDashboard();
    }
}
