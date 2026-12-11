async function openResultPage(attemptId) {
    showLoader('Memuat hasil dan pembahasan...');
    const { data: att } = await sb
        .from('exam_attempts')
        .select('*, profiles(full_name, nisn, school, class), exam_packages(package_name, show_explanations), exam_results(*)')
        .eq('id', attemptId)
        .single();

    const res = att.exam_results?.[0] || att.exam_results;
    document.getElementById('res-final-score').textContent = res?.final_score ?? att.total_score;
    document.getElementById('res-name').textContent = att.profiles?.full_name || '-';
    document.getElementById('res-school').textContent = `${att.profiles?.nisn || '-'} / ${att.profiles?.school || '-'}`;
    document.getElementById('res-package').textContent = att.exam_packages?.package_name || '-';
    document.getElementById('res-duration').textContent = `${Math.ceil((att.duration_seconds || 0) / 60)} Menit`;
    document.getElementById('res-correct').textContent = res?.total_correct ?? 0;
    document.getElementById('res-wrong').textContent = res?.total_wrong ?? 0;
    document.getElementById('res-unanswered').textContent = res?.total_unanswered ?? 0;

    const expWrapper = document.getElementById('res-explanations-wrapper');
    const expList = document.getElementById('res-explanations-list');
    expList.innerHTML = '';

    if (att.exam_packages?.show_explanations || currentProfile?.role === 'admin') {
        expWrapper.classList.remove('hidden');
        const { data: reviews } = await sb.rpc('get_attempt_review', { p_attempt_id: attemptId });

        (reviews || []).forEach((item, idx) => {
            const badge = item.is_correct 
                ? `<span class="bg-emerald-100 text-emerald-800 text-xs font-extrabold px-2.5 py-1 rounded">BENAR</span>`
                : `<span class="bg-red-100 text-red-800 text-xs font-extrabold px-2.5 py-1 rounded">SALAH / KOSONG</span>`;

            const optionsHtml = (item.options || []).map(o => {
                const isUserPicked = Array.isArray(item.selected_answers) && item.selected_answers.includes(o.id);
                const keyBadge = o.is_correct ? '<strong class="text-emerald-700">[Kunci]</strong>' : '';
                const userBadge = isUserPicked ? '<strong class="text-blue-700">[Jawabanmu]</strong>' : '';
                return `<li class="text-xs py-1">${o.option_label}. ${o.option_text} ${keyBadge} ${userBadge}</li>`;
            }).join('');

            expList.innerHTML += `
                <div class="border border-slate-200 rounded-xl p-4 space-y-2 break-inside-avoid">
                    <div class="flex justify-between items-center">
                        <span class="font-extrabold text-sm text-blue-900">Soal Nomor ${idx + 1}</span>
                        ${badge}
                    </div>
                    ${item.image_url ? `<img src="${item.image_url}" crossorigin="anonymous" class="max-h-48 rounded-lg border my-2">` : ''}
                    <p class="text-sm text-slate-800 font-medium">${item.question_text}</p>
                    <ul class="pl-4 border-l-2 border-slate-200 space-y-1">${optionsHtml}</ul>
                    <div class="bg-blue-50 p-3 rounded-lg text-xs text-slate-700 mt-2">
                        <strong class="text-blue-900 block mb-1">Pembahasan:</strong>
                        ${item.explanation || 'Tidak ada catatan pembahasan.'}
                    </div>
                </div>
            `;
        });
    } else {
        expWrapper.classList.add('hidden');
    }

    hideLoader();
    showView('view-exam-result');
}

function downloadResultAndExplanationPDF() {
    const element = document.getElementById('printable-result-area');
    const studentName = document.getElementById('res-name').textContent.replace(/\s+/g, '_');
    const opt = {
        margin: [10, 10, 10, 10],
        filename: `Hasil_TryOut_TKA_${studentName}.pdf`,
        image: { type: 'jpeg', quality: 0.95 },
        html2canvas: { scale: 2, useCORS: true },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
    };
    html2pdf().set(opt).from(element).save();
}
