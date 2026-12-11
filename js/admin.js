let adminChartInstance = null;

function switchAdminTab(tabId) {
    document.querySelectorAll('.admin-tab').forEach(el => el.classList.add('hidden'));
    document.getElementById(tabId).classList.remove('hidden');

    document.querySelectorAll('.admin-nav-btn').forEach(btn => btn.classList.remove('bg-blue-600', 'text-white'));
    event.currentTarget.classList.add('bg-blue-600', 'text-white');

    if (tabId === 'tab-admin-overview') loadAdminOverview();
    if (tabId === 'tab-admin-users') loadAdminUsers();
    if (tabId === 'tab-admin-questions') loadAdminQuestions();
    if (tabId === 'tab-admin-packages') loadAdminPackages();
    if (tabId === 'tab-admin-monitoring') loadAdminMonitoring();
}

async function loadAdminOverview() {
    const { data: users } = await sb.from('profiles').select('id').eq('role', 'participant');
    const { data: attempts } = await sb.from('exam_attempts').select('*, profiles(full_name, school), exam_packages(package_name)');
    const { count: pkgCount } = await sb.from('exam_packages').select('*', { count: 'exact', head: true });

    const totalUsers = users?.length || 0;
    const completed = (attempts || []).filter(a => a.status === 'completed');
    const inProgress = (attempts || []).filter(a => a.status === 'in_progress');
    const avgScore = completed.length > 0 
        ? (completed.reduce((sum, a) => sum + Number(a.total_score || 0), 0) / completed.length).toFixed(1)
        : 0;

    document.getElementById('stat-total-users').textContent = totalUsers;
    document.getElementById('stat-completed').textContent = completed.length;
    document.getElementById('stat-inprogress').textContent = inProgress.length;
    document.getElementById('stat-notstarted').textContent = Math.max(0, totalUsers - completed.length - inProgress.length);
    document.getElementById('stat-packages').textContent = pkgCount || 0;
    document.getElementById('stat-avg-score').textContent = avgScore;

    // Aktivitas Real-time
    const feed = document.getElementById('realtime-activity-feed');
    feed.innerHTML = (attempts || []).slice(0, 15).map(a => `
        <div class="p-2.5 rounded-lg bg-slate-50 border flex justify-between items-center">
            <div>
                <strong>${a.profiles?.full_name || '-'}</strong> (${a.profiles?.school || '-'})
                <span class="block text-slate-400">${a.exam_packages?.package_name || '-'}</span>
            </div>
            <span class="px-2 py-1 rounded font-bold ${a.status === 'completed' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}">
                ${a.status === 'completed' ? `Selesai (${a.total_score})` : 'Mengerjakan...'}
            </span>
        </div>
    `).join('');

    // Grafik Sebaran Nilai
    const buckets = [0, 0, 0, 0]; // <50, 50-69, 70-84, 85-100
    completed.forEach(a => {
        const s = Number(a.total_score || 0);
        if (s < 50) buckets[0]++; else if (s < 70) buckets[1]++; else if (s < 85) buckets[2]++; else buckets[3]++;
    });

    const ctx = document.getElementById('adminScoreChart');
    if (adminChartInstance) adminChartInstance.destroy();
    adminChartInstance = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: ['< 50', '50 - 69', '70 - 84', '85 - 100'],
            datasets: [{ label: 'Jumlah Peserta', data: buckets, backgroundColor: ['#ef4444', '#f59e0b', '#3b82f6', '#10b981'] }]
        }
    });
}

// --- MANAJEMEN PESERTA ---
async function loadAdminUsers() {
    const { data } = await sb.from('profiles').select('*').eq('role', 'participant').order('created_at', { ascending: false });
    const tbody = document.getElementById('admin-users-tbody');
    tbody.innerHTML = (data || []).map(u => `
        <tr>
            <td class="p-3 font-bold">${u.full_name}</td>
            <td class="p-3 font-mono text-xs">${u.username}</td>
            <td class="p-3 text-xs">${u.nisn || '-'}</td>
            <td class="p-3 text-xs">${u.school || '-'} (${u.class || '-'})</td>
            <td class="p-3"><span class="px-2 py-0.5 rounded-full text-xs font-bold ${u.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}">${u.is_active ? 'Aktif' : 'Nonaktif'}</span></td>
            <td class="p-3 text-right space-x-1">
                <button onclick="resetParticipantPassword('${u.id}', '${u.username}')" class="px-2 py-1 bg-amber-100 text-amber-800 rounded text-xs font-bold">Reset PW</button>
                <button onclick="toggleParticipantStatus('${u.id}', ${!u.is_active})" class="px-2 py-1 bg-slate-200 rounded text-xs font-bold">${u.is_active ? 'Nonaktifkan' : 'Aktifkan'}</button>
            </td>
        </tr>
    `).join('');
}

document.getElementById('form-add-participant').addEventListener('submit', async (e) => {
    e.preventDefault();
    showLoader('Membuat akun peserta...');
    const { error } = await sb.rpc('admin_create_user', {
        p_username: document.getElementById('new-p-username').value,
        p_password: document.getElementById('new-p-password').value,
        p_full_name: document.getElementById('new-p-name').value,
        p_nisn: document.getElementById('new-p-nisn').value,
        p_school: document.getElementById('new-p-school').value,
        p_class: document.getElementById('new-p-class').value,
        p_role: 'participant'
    });
    hideLoader();
    if (error) alert('Gagal: ' + error.message);
    else { e.target.reset(); loadAdminUsers(); }
});

async function resetParticipantPassword(userId, username) {
    const newPw = prompt(`Masukkan password baru untuk ${username}:`);
    if (!newPw) return;
    await sb.rpc('admin_reset_password', { p_user_id: userId, p_new_password: newPw });
    alert('Password berhasil direset.');
}

async function toggleParticipantStatus(userId, newStatus) {
    await sb.from('profiles').update({ is_active: newStatus }).eq('id', userId);
    loadAdminUsers();
}

function downloadParticipantTemplate() {
    const ws = XLSX.utils.json_to_sheet([
        { full_name: 'Ahmad Fauzi', username: 'ahmad6a', password: '123456', nisn: '0123456789', school: 'SDN 1 Cipta Cendikia', class: '6A' }
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Peserta');
    XLSX.writeFile(wb, 'Template_Akun_Peserta_TKA.xlsx');
}

async function importParticipantsExcel(event) {
    const file = event.target.files[0];
    if (!file) return;
    showLoader('Mengimpor akun peserta dari Excel...');
    const data = await file.arrayBuffer();
    const wb = XLSX.read(data);
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]);

    for (const r of rows) {
        await sb.rpc('admin_create_user', {
            p_username: String(r.username),
            p_password: String(r.password || '123456'),
            p_full_name: String(r.full_name),
            p_nisn: String(r.nisn || ''),
            p_school: String(r.school || ''),
            p_class: String(r.class || ''),
            p_role: 'participant'
        });
    }
    hideLoader();
    alert(`${rows.length} akun peserta berhasil diproses.`);
    loadAdminUsers();
}

async function exportParticipantsExcel() {
    const { data } = await sb.from('profiles').select('full_name, username, nisn, school, class, is_active').eq('role', 'participant');
    const ws = XLSX.utils.json_to_sheet(data || []);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Daftar_Peserta');
    XLSX.writeFile(wb, 'Daftar_Peserta_TryOut_TKA.xlsx');
}

// --- BANK SOAL ---
function renderAdminOptionInputs() {
    const type = document.getElementById('q-type').value;
    const box = document.getElementById('admin-options-builder');
    if (type === 'PG' || type === 'PGK_MCMA') {
        box.innerHTML = ['A', 'B', 'C', 'D'].map(lbl => `
            <div class="flex items-center gap-2">
                <input type="${type === 'PG' ? 'radio' : 'checkbox'}" name="correct_opt" value="${lbl}" class="w-4 h-4">
                <span class="font-bold w-6">${lbl}.</span>
                <input type="text" id="opt-text-${lbl}" placeholder="Teks pilihan ${lbl}" required class="flex-1 border rounded-lg px-3 py-1.5 text-sm bg-white">
            </div>
        `).join('') + `<p class="text-xs text-slate-500 mt-1">*Centang pilihan yang menjadi kunci jawaban benar.</p>`;
    } else {
        box.innerHTML = [1, 2, 3].map(num => `
            <div class="flex items-center gap-2">
                <span class="font-bold text-xs w-24">Pernyataan ${num}:</span>
                <input type="text" id="cat-text-${num}" placeholder="Teks pernyataan ${num}" required class="flex-1 border rounded-lg px-3 py-1.5 text-sm bg-white">
                <select id="cat-ans-${num}" class="border rounded-lg px-2 py-1.5 text-xs font-bold bg-white">
                    <option value="Benar">Benar</option>
                    <option value="Salah">Salah</option>
                </select>
            </div>
        `).join('');
    }
}

async function loadAdminQuestions() {
    renderAdminOptionInputs();
    const { data: subjects } = await sb.from('subjects').select('*');
    const subjSelect = document.getElementById('q-subject');
    if (!subjects || subjects.length === 0) {
        const { data: created } = await sb.from('subjects').insert([{ subject_name: 'Literasi & Numerasi TKA' }]).select();
        subjSelect.innerHTML = `<option value="${created[0].id}">${created[0].subject_name}</option>`;
    } else {
        subjSelect.innerHTML = subjects.map(s => `<option value="${s.id}">${s.subject_name}</option>`).join('');
    }

    const { data: questions } = await sb.from('question_banks').select('*, question_options(*)').order('created_at', { ascending: false });
    document.getElementById('admin-questions-list').innerHTML = (questions || []).map((q, i) => `
        <div class="bg-white p-4 rounded-xl border border-slate-200 flex justify-between items-start gap-4">
            <div>
                <span class="text-xs font-bold bg-blue-100 text-blue-800 px-2 py-0.5 rounded">${q.question_type}</span>
                <span class="text-xs text-slate-400 ml-2">${q.material || 'Umum'}</span>
                <p class="font-semibold text-sm mt-1">${i + 1}. ${q.question_text}</p>
            </div>
            <button onclick="deleteQuestion('${q.id}')" class="text-xs text-red-600 font-bold hover:underline">Hapus</button>
        </div>
    `).join('');
}

document.getElementById('form-add-question').addEventListener('submit', async (e) => {
    e.preventDefault();
    showLoader('Menyimpan soal...');
    let imageUrl = null;
    const fileInput = document.getElementById('q-image-file');
    if (fileInput.files.length > 0) {
        const file = fileInput.files[0];
        const filePath = `soal_${Date.now()}_${file.name}`;
        const { error: upErr } = await sb.storage.from('exam-images').upload(filePath, file);
        if (!upErr) {
            const { data: pub } = sb.storage.from('exam-images').getPublicUrl(filePath);
            imageUrl = pub.publicUrl;
        }
    }

    const qType = document.getElementById('q-type').value;
    const { data: newQ, error } = await sb.from('question_banks').insert({
        subject_id: document.getElementById('q-subject').value,
        question_type: qType,
        reading_text: document.getElementById('q-reading').value || null,
        question_text: document.getElementById('q-text').value,
        image_url: imageUrl,
        material: document.getElementById('q-material').value,
        difficulty: document.getElementById('q-difficulty').value,
        explanation: document.getElementById('q-explanation').value
    }).select().single();

    if (error) { hideLoader(); alert(error.message); return; }

    let optionsPayload = [];
    if (qType === 'PG' || qType === 'PGK_MCMA') {
        const checked = Array.from(document.querySelectorAll('input[name="correct_opt"]:checked')).map(el => el.value);
        optionsPayload = ['A', 'B', 'C', 'D'].map(lbl => ({
            question_id: newQ.id,
            option_label: lbl,
            option_text: document.getElementById(`opt-text-${lbl}`).value,
            is_correct: checked.includes(lbl)
        }));
    } else {
        optionsPayload = [1, 2, 3].map(num => ({
            question_id: newQ.id,
            option_label: `P${num}`,
            option_text: document.getElementById(`cat-text-${num}`).value,
            category_answer: document.getElementById(`cat-ans-${num}`).value
        }));
    }

    await sb.from('question_options').insert(optionsPayload);
    hideLoader();
    e.target.reset();
    loadAdminQuestions();
});

async function deleteQuestion(id) {
    if (!confirm('Hapus soal ini?')) return;
    await sb.from('question_banks').delete().eq('id', id);
    loadAdminQuestions();
}

function downloadQuestionTemplate() {
    const ws = XLSX.utils.json_to_sheet([
        { question_type: 'PG', material: 'Bilangan', question_text: 'Hasil dari 25 x 4 adalah...', opt_a: '80', opt_b: '100', opt_c: '120', opt_d: '150', correct_key: 'B', explanation: '25 dikali 4 sama dengan 100.' }
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Bank_Soal');
    XLSX.writeFile(wb, 'Template_Import_Soal_TKA.xlsx');
}

async function importQuestionsExcel(event) {
    const file = event.target.files[0];
    if (!file) return;
    showLoader('Mengimpor soal dari Excel...');
    const data = await file.arrayBuffer();
    const wb = XLSX.read(data);
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]);
    const subjectId = document.getElementById('q-subject').value;

    for (const r of rows) {
        const { data: q } = await sb.from('question_banks').insert({
            subject_id: subjectId,
            question_type: r.question_type || 'PG',
            material: r.material || '',
            question_text: r.question_text,
            explanation: r.explanation || ''
        }).select().single();

        if (q) {
            const keys = String(r.correct_key || '').split(',').map(k => k.trim().toUpperCase());
            await sb.from('question_options').insert([
                { question_id: q.id, option_label: 'A', option_text: String(r.opt_a), is_correct: keys.includes('A') },
                { question_id: q.id, option_label: 'B', option_text: String(r.opt_b), is_correct: keys.includes('B') },
                { question_id: q.id, option_label: 'C', option_text: String(r.opt_c), is_correct: keys.includes('C') },
                { question_id: q.id, option_label: 'D', option_text: String(r.opt_d), is_correct: keys.includes('D') }
            ]);
        }
    }
    hideLoader();
    alert(`${rows.length} soal berhasil diimpor!`);
    loadAdminQuestions();
}

// --- PAKET TRY OUT ---
document.getElementById('form-add-package').addEventListener('submit', async (e) => {
    e.preventDefault();
    showLoader('Membuat paket try out...');
    const { data: pkg, error } = await sb.from('exam_packages').insert({
        package_name: document.getElementById('pkg-name').value,
        duration: Number(document.getElementById('pkg-duration').value),
        start_time: new Date(document.getElementById('pkg-start').value).toISOString(),
        end_time: new Date(document.getElementById('pkg-end').value).toISOString(),
        randomize_questions: document.getElementById('pkg-random-q').checked,
        show_results: document.getElementById('pkg-show-res').checked,
        show_explanations: document.getElementById('pkg-show-exp').checked
    }).select().single();

    // Otomatis tautkan semua soal dari bank soal ke paket baru (bisa disesuaikan)
    const { data: allQ } = await sb.from('question_banks').select('id');
    if (pkg && allQ?.length) {
        const links = allQ.map((q, idx) => ({ exam_id: pkg.id, question_id: q.id, question_order: idx + 1 }));
        await sb.from('exam_questions').insert(links);
    }
    hideLoader();
    if (error) alert(error.message);
    else { e.target.reset(); loadAdminPackages(); }
});

async function loadAdminPackages() {
    const { data } = await sb.from('exam_packages').select('*').order('created_at', { ascending: false });
    document.getElementById('admin-packages-list').innerHTML = (data || []).map(p => `
        <div class="bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
            <div class="flex justify-between items-start">
                <div>
                    <h3 class="font-extrabold text-base">${p.package_name}</h3>
                    <p class="text-xs text-slate-500">Durasi: ${p.duration} Menit</p>
                </div>
                <span class="px-2.5 py-1 rounded-full text-xs font-bold ${p.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200'}">${p.is_active ? 'Aktif' : 'Nonaktif'}</span>
            </div>
            <div class="flex flex-wrap gap-2 pt-2 border-t text-xs">
                <button onclick="togglePackageFlag('${p.id}', 'show_results', ${!p.show_results})" class="px-3 py-1.5 rounded-lg border font-bold ${p.show_results ? 'bg-blue-50 text-blue-700 border-blue-200' : ''}">
                    Nilai: ${p.show_results ? 'Tampil' : 'Sembunyi'}
                </button>
                <button onclick="togglePackageFlag('${p.id}', 'show_explanations', ${!p.show_explanations})" class="px-3 py-1.5 rounded-lg border font-bold ${p.show_explanations ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : ''}">
                    Pembahasan: ${p.show_explanations ? 'Terbuka' : 'Terkunci'}
                </button>
                <button onclick="togglePackageFlag('${p.id}', 'is_active', ${!p.is_active})" class="px-3 py-1.5 rounded-lg border font-bold">
                    ${p.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                </button>
            </div>
        </div>
    `).join('');
}

async function togglePackageFlag(id, field, val) {
    await sb.from('exam_packages').update({ [field]: val }).eq('id', id);
    loadAdminPackages();
}

// --- MONITORING HASIL ---
async function loadAdminMonitoring() {
    const { data } = await sb
        .from('exam_attempts')
        .select('*, profiles(full_name, nisn, school, class), exam_packages(package_name), exam_results(*)')
        .order('total_score', { ascending: false });

    document.getElementById('admin-monitoring-tbody').innerHTML = (data || []).map(a => {
        const r = a.exam_results?.[0] || a.exam_results || {};
        return `
            <tr>
                <td class="p-3 font-bold">${a.profiles?.full_name || '-'} <span class="block text-xs font-normal text-slate-400">${a.profiles?.nisn || ''}</span></td>
                <td class="p-3 text-xs">${a.profiles?.school || '-'} (${a.profiles?.class || '-'})</td>
                <td class="p-3 text-xs font-semibold">${a.exam_packages?.package_name || '-'}</td>
                <td class="p-3 text-xs"><span class="text-emerald-600 font-bold">${r.total_correct ?? 0}B</span> / <span class="text-red-600 font-bold">${r.total_wrong ?? 0}S</span> / ${r.total_unanswered ?? 0}K</td>
                <td class="p-3 font-black text-blue-700">${a.total_score}</td>
                <td class="p-3 text-xs font-bold">${a.status === 'completed' ? 'Selesai' : 'Sedang Ujian'}</td>
            </tr>
        `;
    }).join('');
}

async function exportMonitoringExcel() {
    const { data } = await sb.from('exam_attempts').select('*, profiles(full_name, nisn, school, class), exam_packages(package_name), exam_results(*)');
    const rows = (data || []).map(a => {
        const r = a.exam_results?.[0] || a.exam_results || {};
        return {
            Nama_Peserta: a.profiles?.full_name,
            NISN: a.profiles?.nisn,
            Sekolah: a.profiles?.school,
            Kelas: a.profiles?.class,
            Paket_Ujian: a.exam_packages?.package_name,
            Benar: r.total_correct ?? 0,
            Salah: r.total_wrong ?? 0,
            Kosong: r.total_unanswered ?? 0,
            Nilai_Akhir: a.total_score,
            Status: a.status
        };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Rekap_Nilai_TKA');
    XLSX.writeFile(wb, 'Rekap_Hasil_TryOut_TKA_Cipta_Cendikia.xlsx');
}
