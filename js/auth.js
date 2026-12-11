function togglePasswordVisibility() {
    const input = document.getElementById('login-password');
    input.type = input.type === 'password' ? 'text' : 'password';
}

document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = document.getElementById('login-username').value.trim().toLowerCase();
    const password = document.getElementById('login-password').value;
    const errBox = document.getElementById('login-error');
    errBox.classList.add('hidden');

    showLoader('Memverifikasi akun...');
    // Konversi username menjadi format email internal Supabase
    const email = username.includes('@') ? username : `${username}@cetak.sch.id`;

    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) {
        hideLoader();
        errBox.textContent = 'Username atau password salah. Hubungi admin jika lupa akun.';
        errBox.classList.remove('hidden');
        return;
    }

    await initSession(data.user);
});

async function initSession(user) {
    currentUser = user;
    const { data: profile, error } = await sb
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .single();

    hideLoader();
    if (error || !profile || !profile.is_active) {
        await sb.auth.signOut();
        alert('Akun Anda tidak aktif atau belum terdaftar.');
        showView('view-login');
        return;
    }

    currentProfile = profile;
    if (profile.role === 'admin') {
        showView('view-admin-dashboard');
        loadAdminOverview();
    } else {
        showView('view-participant-dashboard');
        loadParticipantDashboard();
    }
}

async function logoutUser() {
    await sb.auth.signOut();
    currentUser = null;
    currentProfile = null;
    showView('view-login');
}

// Cek sesi otomatis saat halaman dimuat ulang (memulihkan sesi peserta)
window.addEventListener('DOMContentLoaded', async () => {
    const { data: { session } } = await sb.auth.getSession();
    if (session?.user) {
        await initSession(session.user);
    } else {
        showView('view-login');
    }
});
