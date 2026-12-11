// Ganti dengan URL dan ANON KEY dari Project Settings -> API di Supabase Anda
const SUPABASE_URL = 'https://twrjzurmsvdwrepirced.supabase.co/rest/v1/';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InR3cmp6dXJtc3Zkd3JlcGlyY2VkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY5MjEyMzAsImV4cCI6MjExMjQ5NzIzMH0.pJX_tvpmKN684Hp8uJ3IgIh0rtbQN7unFA20St7JNs4';

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let currentUser = null;
let currentProfile = null;

function showLoader(text = 'Memuat data...') {
    document.getElementById('loader-text').textContent = text;
    document.getElementById('global-loader').classList.remove('hidden');
    document.getElementById('global-loader').classList.add('flex');
}

function hideLoader() {
    document.getElementById('global-loader').classList.add('hidden');
    document.getElementById('global-loader').classList.remove('flex');
}

function showView(viewId) {
    document.querySelectorAll('section[id^="view-"]').forEach(el => el.classList.add('hidden'));
    document.getElementById(viewId).classList.remove('hidden');
}

function zoomImage(src) {
    document.getElementById('zoomed-image-src').src = src;
    document.getElementById('image-zoom-modal').classList.remove('hidden');
    document.getElementById('image-zoom-modal').classList.add('flex');
}
