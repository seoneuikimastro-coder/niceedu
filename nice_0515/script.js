// 가정한 내용:
// - Supabase REST API를 통해 회원가입 정보를 users 테이블에 저장하고, 로그인 시 login_history 테이블에 이력을 남깁니다.
// - 인증 정보는 브라우저의 localStorage에 저장하여 세션을 유지합니다.
// - 보안을 위해 API 키와 URL은 상수로 관리하며, 실제 운영 시에는 환경 변수로 처리해야 합니다.

const WEATHER_API_KEY = 'YOUR_ACCUWEATHER_API_KEY';
const DART_API_KEY = 'YOUR_DART_API_KEY';
const SUPABASE_URL = 'YOUR_SUPABASE_URL';
const SUPABASE_ANON_KEY = 'YOUR_SUPABASE_ANON_KEY';

document.addEventListener('DOMContentLoaded', () => {
    // Auth 관련 요소
    const authOverlay = document.getElementById('auth-overlay');
    const loginForm = document.getElementById('login-form');
    const signupForm = document.getElementById('signup-form');
    const goSignup = document.getElementById('go-signup');
    const goLogin = document.getElementById('go-login');
    const logoutBtn = document.getElementById('logout-btn');
    const userAvatar = document.getElementById('user-avatar');
    const authSubtitle = document.getElementById('auth-subtitle');

    // UI 섹션들
    const navButtons = document.querySelectorAll('.nav-btn');
    const newsGrid = document.getElementById('news-grid');
    const loadingState = document.getElementById('loading');
    const errorState = document.getElementById('error');
    const categoryTitle = document.getElementById('category-title');
    const stockInfoSection = document.getElementById('stock-info-section');
    const companyInfoSection = document.getElementById('company-info-section');
    const infoSection = document.querySelector('.info-section');
    const tickerContent = document.getElementById('ticker-content');
    const searchInput = document.getElementById('search-input');
    const searchBtn = document.getElementById('search-btn');
    const downloadBtn = document.getElementById('download-btn');

    // 주가 관련 요소
    const currentPriceEl = document.getElementById('current-price');
    const priceChangeEl = document.getElementById('price-change');
    const stockTimeEl = document.getElementById('stock-time');
    const techSignalEl = document.getElementById('tech-signal');
    const marketSignalEl = document.getElementById('market-signal');

    let currentNewsData = [];
    let bookmarks = JSON.parse(localStorage.getItem('nice-news-bookmarks') || '[]');

    const keywordMap = {
        '회사동향': '"나이스평가정보"',
        'CB': '"나이스평가정보" (개인신용평가 OR 신용점수 OR 마이데이터)',
        '기업정보': '"나이스평가정보" (기업정보 OR TCB OR 기술신용평가)',
        '데이터사업': '"나이스평가정보" (빅데이터 OR 데이터플랫폼 OR AI)',
        '주가': '"나이스평가정보" (주가 OR 실적 OR 공시)'
    };

    // --- 인증 기능 (Auth) ---
    function checkSession() {
        const session = JSON.parse(localStorage.getItem('nice_hub_session'));
        if (session) {
            authOverlay.style.display = 'none';
            logoutBtn.style.display = 'flex';
            userAvatar.textContent = session.name.charAt(0);
            fetchNews('회사동향');
            fetchWeather();
        } else {
            authOverlay.style.display = 'flex';
            logoutBtn.style.display = 'none';
        }
    }

    // 회원가입 처리
    async function handleSignup(e) {
        e.preventDefault();
        const empId = document.getElementById('signup-emp-id').value;
        const name = document.getElementById('signup-name').value;
        const contact = document.getElementById('signup-contact').value;

        try {
            const response = await fetch(`${SUPABASE_URL}/rest/v1/users`, {
                method: 'POST',
                headers: {
                    'apikey': SUPABASE_ANON_KEY,
                    'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
                    'Content-Type': 'application/json',
                    'Prefer': 'return=representation'
                },
                body: JSON.stringify({ emp_id: empId, name: name, contact: contact })
            });

            if (response.ok) {
                alert('회원가입이 완료되었습니다. 로그인해주세요.');
                signupForm.style.display = 'none';
                loginForm.style.display = 'flex';
                authSubtitle.textContent = '가입한 정보로 로그인해주세요.';
            } else {
                const err = await response.json();
                throw new Error(err.message || '회원가입 실패');
            }
        } catch (err) {
            alert(`회원가입 오류: ${err.message}`);
        }
    }

    // 로그인 처리
    async function handleLogin(e) {
        e.preventDefault();
        const empId = document.getElementById('login-emp-id').value;
        const name = document.getElementById('login-name').value;

        try {
            const response = await fetch(`${SUPABASE_URL}/rest/v1/users?emp_id=eq.${empId}&name=eq.${name}&select=*`, {
                headers: {
                    'apikey': SUPABASE_ANON_KEY,
                    'Authorization': `Bearer ${SUPABASE_ANON_KEY}`
                }
            });

            const users = await response.json();

            if (users.length > 0) {
                // 로그인 이력 기록
                await fetch(`${SUPABASE_URL}/rest/v1/login_history`, {
                    method: 'POST',
                    headers: {
                        'apikey': SUPABASE_ANON_KEY,
                        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({ emp_id: empId })
                });

                localStorage.setItem('nice_hub_session', JSON.stringify(users[0]));
                checkSession();
            } else {
                alert('일치하는 회원 정보가 없습니다.');
            }
        } catch (err) {
            alert(`로그인 오류: ${err.message}`);
        }
    }

    // 로그아웃 처리
    function handleLogout() {
        if (confirm('로그아웃 하시겠습니까?')) {
            localStorage.removeItem('nice_hub_session');
            window.location.reload();
        }
    }

    // --- 기업개황 조회 기능 ---
    const corpCodeInput = document.getElementById('corp-code-input');
    const fetchCompanyBtn = document.getElementById('fetch-company-btn');
    const companyResultContainer = document.getElementById('company-result-container');

    async function fetchCompanyInfo(corpCode) {
        if (!corpCode || corpCode.length !== 8) {
            alert('고유번호 8자리를 정확히 입력해주세요.');
            return;
        }
        companyResultContainer.innerHTML = '<div class="loading-state"><span class="material-symbols-rounded loading-icon">sync</span></div>';
        const url = `https://opendart.fss.or.kr/api/company.json?crtfc_key=${DART_API_KEY}&corp_code=${corpCode}`;
        const proxyUrl = `https://api.allorigins.win/get?url=${encodeURIComponent(url)}`;
        try {
            const response = await fetch(proxyUrl);
            const rawData = await response.json();
            const data = JSON.parse(rawData.contents);
            if (data.status !== '000') {
                companyResultContainer.innerHTML = `<p style="color: #ef4444; padding: 1rem;">오류: ${data.message}</p>`;
                return;
            }
            renderCompanyInfo(data);
        } catch (error) {
            companyResultContainer.innerHTML = '<p style="color: #ef4444; padding: 1rem;">데이터 로딩 중 오류가 발생했습니다.</p>';
        }
    }

    function renderCompanyInfo(data) {
        const fields = [
            { label: '정식명칭', key: 'corp_name' }, { label: '영문명칭', key: 'corp_name_eng' },
            { label: '종목명', key: 'stock_name' }, { label: '종목코드', key: 'stock_code' },
            { label: '대표자명', key: 'ceo_nm' }, { label: '법인구분', key: 'corp_cls' },
            { label: '법인등록번호', key: 'jurir_no' }, { label: '사업자등록번호', key: 'bizr_no' },
            { label: '주소', key: 'adres' }, { label: '홈페이지', key: 'hm_url' },
            { label: '전화번호', key: 'phn_no' }, { label: '팩스번호', key: 'fax_no' },
            { label: '업종코드', key: 'induty_code' }, { label: '설립일', key: 'est_dt' },
            { label: '결산월', key: 'acc_mt' }
        ];
        companyResultContainer.innerHTML = fields.map(field => `
            <div class="info-item">
                <span class="info-label">${field.label}</span>
                <span class="info-value">${data[field.key] || '-'}</span>
            </div>
        `).join('');
    }

    // --- 날씨 티커 기능 ---
    async function fetchWeather() {
        const url = `http://dataservice.accuweather.com/currentconditions/v1/topcities/50?apikey=${WEATHER_API_KEY}&language=ko-kr`;
        const proxyUrl = `https://api.allorigins.win/get?url=${encodeURIComponent(url)}`;
        try {
            const response = await fetch(proxyUrl);
            const data = await response.json();
            const weatherData = JSON.parse(data.contents);
            if (Array.isArray(weatherData)) {
                tickerContent.innerHTML = '';
                const items = [...weatherData, ...weatherData];
                items.forEach(city => {
                    const item = document.createElement('span');
                    item.className = 'ticker-item';
                    item.innerHTML = `<strong>${city.EnglishName}</strong> <span>${city.Temperature.Metric.Value}°C</span> <small>${city.WeatherText}</small>`;
                    tickerContent.appendChild(item);
                });
            }
        } catch (error) {}
    }

    // --- 뉴스 및 주가 기능 ---
    async function fetchNews(category, customKeyword = null) {
        newsGrid.innerHTML = '';
        loadingState.style.display = 'flex';
        errorState.style.display = 'none';
        if (categoryTitle) categoryTitle.textContent = customKeyword ? `검색: ${customKeyword}` : category;
        stockInfoSection.style.display = (category === '주가') ? 'block' : 'none';
        companyInfoSection.style.display = (category === '기업개황') ? 'block' : 'none';
        newsGrid.style.display = (category === '기업개황') ? 'none' : 'grid';
        infoSection.style.display = (category === '기업개황') ? 'none' : 'block';
        if (category === '주가') fetchStockPrice();
        if (category === '기업개황') { loadingState.style.display = 'none'; return; }
        const keyword = customKeyword || keywordMap[category] || '"나이스평가정보"';
        const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(keyword)}&hl=ko&gl=KR&ceid=KR:ko`;
        const proxyUrl = `https://api.allorigins.win/get?url=${encodeURIComponent(rssUrl)}`;
        try {
            const response = await fetch(proxyUrl);
            const data = await response.json();
            const parser = new DOMParser();
            const xmlDoc = parser.parseFromString(data.contents, "text/xml");
            const items = xmlDoc.querySelectorAll('item');
            currentNewsData = [];
            if (items.length === 0) {
                newsGrid.innerHTML = '<p style="grid-column: 1/-1; text-align:center; color: var(--text-muted); padding: 4rem;">관련 뉴스가 없습니다.</p>';
            } else {
                Array.from(items).slice(0, 15).forEach((item, index) => {
                    const newsItem = {
                        id: item.querySelector('link')?.textContent,
                        title: item.querySelector('title')?.textContent,
                        link: item.querySelector('link')?.textContent,
                        pubDate: item.querySelector('pubDate')?.textContent,
                        source: item.querySelector('source')?.textContent,
                        description: item.querySelector('description')?.textContent
                    };
                    currentNewsData.push(newsItem);
                    renderNewsCard(newsItem, index);
                });
            }
        } catch (error) { errorState.style.display = 'flex'; } finally { loadingState.style.display = 'none'; }
    }

    function renderNewsCard(item, index = 0) {
        const dateObj = new Date(item.pubDate);
        const formattedDate = isNaN(dateObj) ? item.pubDate : `${dateObj.getFullYear()}.${String(dateObj.getMonth() + 1).padStart(2, '0')}.${String(dateObj.getDate()).padStart(2, '0')}`;
        const isBookmarked = bookmarks.some(b => b.id === item.id);
        const card = document.createElement('div');
        card.className = 'news-card';
        card.style.animationDelay = `${index * 0.05}s`;
        card.innerHTML = `
            <div class="news-source">${item.source}</div>
            <a href="${item.link}" target="_blank" class="news-title" style="text-decoration:none; color:inherit;">${item.title}</a>
            <div class="news-footer">
                <div class="news-date"><span class="material-symbols-rounded" style="font-size: 1rem;">schedule</span>${formattedDate}</div>
                <button class="bookmark-btn ${isBookmarked ? 'active' : ''}" data-id="${item.id}">
                    <span class="material-symbols-rounded">${isBookmarked ? 'bookmark' : 'bookmark_border'}</span>
                </button>
            </div>
        `;
        newsGrid.appendChild(card);
    }

    async function fetchStockPrice() {
        const symbol = '030190.KS';
        const url = `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}`;
        const proxyUrl = `https://api.allorigins.win/get?url=${encodeURIComponent(url)}`;
        try {
            const response = await fetch(proxyUrl);
            const rawData = await response.json();
            const data = JSON.parse(rawData.contents);
            const meta = data.chart.result[0].meta;
            const price = meta.regularMarketPrice;
            const changePercent = ((price - meta.previousClose) / meta.previousClose) * 100;
            currentPriceEl.textContent = price.toLocaleString();
            priceChangeEl.textContent = `${changePercent > 0 ? '+' : ''}${((price - meta.previousClose)).toLocaleString()} (${changePercent.toFixed(2)}%)`;
            priceChangeEl.className = `p-change ${changePercent > 0 ? 'price-up' : 'price-down'}`;
        } catch (e) {}
    }

    // --- 이벤트 바인딩 ---
    goSignup.onclick = () => { loginForm.style.display = 'none'; signupForm.style.display = 'flex'; authSubtitle.textContent = '사용자 정보를 입력해 회원가입 하세요.'; };
    goLogin.onclick = () => { signupForm.style.display = 'none'; loginForm.style.display = 'flex'; authSubtitle.textContent = '서비스 이용을 위해 로그인해주세요.'; };
    
    loginForm.onsubmit = handleLogin;
    signupForm.onsubmit = handleSignup;
    logoutBtn.onclick = handleLogout;

    navButtons.forEach(btn => {
        btn.addEventListener('click', (e) => {
            navButtons.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            if (btn.id === 'bookmark-view-btn') showBookmarks();
            else fetchNews(btn.dataset.category);
        });
    });

    fetchCompanyBtn.addEventListener('click', () => fetchCompanyInfo(corpCodeInput.value.trim()));
    searchBtn.addEventListener('click', () => { const query = searchInput.value.trim(); if (query) fetchNews(null, query); });

    // 초기 실행
    checkSession();
});
