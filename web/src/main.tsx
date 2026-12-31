/* حاضرینو — React + TypeScript UI. React is served locally from /vendor to keep Telegram WebView independent from CDNs. */
const h = React.createElement;
const statusLabels: Record<string, string> = {
  present: 'حاضر', late: 'با تأخیر', absent: 'غایب', excused_absence: 'غیبت موجه', not_marked: 'ثبت‌نشده',
  pending: 'در انتظار بررسی', approved: 'تأیید شده', rejected: 'رد شده', reviewed: 'بررسی شد', needs_revision: 'نیازمند بازبینی'
};
const statusClasses: Record<string, string> = {
  present: 'success', late: 'warning', absent: 'danger', excused_absence: 'info', not_marked: 'neutral',
  pending: 'warning', approved: 'success', rejected: 'danger', reviewed: 'success', needs_revision: 'warning'
};
const navItems: Record<string, { label: string; icon: string; description?: string }[]> = {
  student: [
    { label: 'نمای کلی', icon: 'home' }, { label: 'کلاس‌های من', icon: 'book' }, { label: 'پیام‌ها', icon: 'message' }, { label: 'حساب کاربری', icon: 'user' }
  ],
  teacher: [
    { label: 'نمای کلی', icon: 'home' }, { label: 'درس‌ها', icon: 'book' }, { label: 'جلسه‌ها', icon: 'calendar' }, { label: 'پیام‌رسانی', icon: 'send' }
  ],
  admin: [
    { label: 'نمای کلی', icon: 'home' }, { label: 'استادان', icon: 'graduation' }, { label: 'دانشجویان', icon: 'users' }
  ]
};

function Icon(props: { name: string; size?: number; className?: string }) {
  const paths: Record<string, string> = {
    home: 'M3 10.5 12 3l9 7.5M5.5 9.5V21h13V9.5M9 21v-7h6v7',
    book: 'M4 4.5A2.5 2.5 0 0 1 6.5 2H20v18H6.5A2.5 2.5 0 0 1 4 17.5zM4 16h16M8 6h7M8 10h7',
    message: 'M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 8.7 3.9a8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z',
    calendar: 'M7 2v4M17 2v4M3 9h18M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM7 13h3M7 17h3M14 13h3',
    users: 'M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M20 8v6M23 11h-6M17 21v-2a4 4 0 0 0-3-3.9',
    user: 'M20 21a8 8 0 0 0-16 0M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10',
    send: 'm22 2-7 20-4-9-9-4zM22 2 11 13',
    plus: 'M12 5v14M5 12h14',
    search: 'm20 20-4.5-4.5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
    bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4',
    chevron: 'm9 18 6-6-6-6',
    down: 'm6 9 6 6 6-6',
    check: 'm5 12 4 4L19 6',
    close: 'M18 6 6 18M6 6l12 12',
    logout: 'M10 17l5-5-5-5M15 12H3M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7',
    clock: 'M12 8v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
    pin: 'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0zM12 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4',
    camera: 'M4 7h3l2-3h6l2 3h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
    shield: 'M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11zM9 12l2 2 4-4',
    graduation: 'm2 10 10-5 10 5-10 5-10-5zM6 12v5c4 3 8 3 12 0v-5M22 10v6',
    file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h8',
    download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
    edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4z',
    trash: 'M3 6h18M8 6V4h8v2M19 6l-1 15H6L5 6M10 11v5M14 11v5',
    eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
    spark: 'm12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9z',
    chart: 'M3 3v18h18M8 15l4-4 3 3 5-7',
    filter: 'M4 5h16M7 12h10M10 19h4',
    wifi: 'M5 12.55a11 11 0 0 1 14.08 0M1.42 9a16 16 0 0 1 21.16 0M8.53 16.11a6 6 0 0 1 6.95 0M12 20h.01',
    info: 'M12 16v-4M12 8h.01M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0',
    arrow: 'M5 12h14M13 6l6 6-6 6',
    upload: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',
    menu: 'M3 6h18M3 12h18M3 18h18',
    refresh: 'M20 7v5h-5M4 17v-5h5M5.6 9A7 7 0 0 1 17 5l3 2M4 17l3 2a7 7 0 0 0 11.4-4',
    lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3',
    checkCircle: 'M22 11.1V12a10 10 0 1 1-5.9-9.1M22 4 12 14l-3-3',
    alert: 'M10.3 3.9 1.8 18.2A2 2 0 0 0 3.5 21h17a2 2 0 0 0 1.7-2.8L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01',
    phone: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.4 19.4 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7l.5 2.8a2 2 0 0 1-.6 1.9L7.7 9.7a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 1.9-.6l2.8.5a2 2 0 0 1 1.7 2.6z'
  };
  return <svg className={'icon ' + (props.className || '')} width={props.size || 20} height={props.size || 20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[props.name] || paths.spark} /></svg>;
}

function BrandMark() { return <div className="brand-mark"><span>ح</span><i /></div>; }
function Badge(props: { value: string; className?: string }) { return <span className={'badge ' + (props.className || statusClasses[props.value] || 'neutral')}>{statusLabels[props.value] || props.value}</span>; }
function Button(props: { children: any; kind?: string; onClick?: () => void; disabled?: boolean; size?: string; type?: any; className?: string }) {
  return <button type={props.type || 'button'} className={`btn ${props.kind || 'primary'} ${props.size || ''} ${props.className || ''}`} disabled={props.disabled} onClick={props.onClick}>{props.children}</button>;
}
function Field(props: { label: string; children: any; hint?: string; className?: string }) { return <label className={'field ' + (props.className || '')}><span>{props.label}</span>{props.children}{props.hint && <small>{props.hint}</small>}</label>; }
function SectionTitle(props: { title: string; subtitle?: string; action?: any }) { return <div className="section-title"><div><h2>{props.title}</h2>{props.subtitle && <p>{props.subtitle}</p>}</div>{props.action}</div>; }
function EmptyState(props: { icon?: string; title: string; description?: string; action?: any }) { return <div className="empty-state"><span className="empty-icon"><Icon name={props.icon || 'file'} size={26} /></span><h3>{props.title}</h3>{props.description && <p>{props.description}</p>}{props.action}</div>; }
function StatCard(props: { title: string; value: string | number; note?: string; icon: string; tone?: string }) { return <div className={'stat-card ' + (props.tone || '')}><div className="stat-top"><span>{props.title}</span><span className="stat-icon"><Icon name={props.icon} size={20} /></span></div><strong>{props.value}</strong>{props.note && <small>{props.note}</small>}</div>; }
function StatusBar(props: { message: string; kind?: string; onClose?: () => void }) { if (!props.message) return null; return <div className={'status-bar ' + (props.kind || 'info')}><Icon name={props.kind === 'error' ? 'alert' : 'info'} size={18} /><span>{props.message}</span>{props.onClose && <button onClick={props.onClose} aria-label="بستن"><Icon name="close" size={16} /></button>}</div>; }
function formatNumber(value: number): string { return new Intl.NumberFormat('fa-IR').format(value || 0); }
function digitsOnly(value: any): string { return String(value ?? '').replace(/[۰-۹]/g, (d:string) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, (d:string) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[^0-9]/g, ''); }
function formatRemaining(seconds: number): string { if (!seconds || seconds < 0) return 'پایان‌یافته'; const minutes = Math.floor(seconds / 60); const sec = seconds % 60; return minutes ? `${formatNumber(minutes)} دقیقه` : `${formatNumber(sec)} ثانیه`; }
function initials(name: string): string { return (name || 'حاضرینو').trim().split(/\s+/).slice(0, 2).map(p => p[0] || '').join(''); }
function isLive(session: TeacherSession): boolean { return !!session.active && Number(session.remaining_seconds) > 0; }
function useLocalStatus(text: string) { return text ? <span className="status-text"><i />{text}</span> : null; }

interface AppState {
  booting: boolean; role: Role; page: string; token: string; actorName: string; telegramName: string;
  student: Student | null; needsFaceRefresh: boolean; faceReference: FaceReference | null;
  courses: Course[]; sessions: TeacherSession[]; classes: StudentClass[]; messages: AppMessage[];
  adminOverview: any; adminTeachers: any[]; adminStudents: any[]; adminQuery: string;
  activeFaceModel: { id: string; label: string; dimensions: number; installed: boolean } | null;
  error: string; notice: string; noticeKind: string; busy: boolean; loginBusy: boolean;
  showCourseForm: boolean; showSessionForm: boolean; showTeacherForm: boolean;
  showStudentForm: boolean; showRosterAdd: boolean;
  selectedCourseId: number | null; selectedSessionId: number | null; detail: any; detailSettings: any;
  displayCode: any; roster: any[]; excuses: ExcuseRequest[]; summaries: SummaryRecord[]; voices: VoiceRecord[];
  features: FeatureSetting[]; rotatingEnabled: boolean; rotatingInterval: number;
  channelChat: string; channelTitle: string; courseMessage: string; courseSettingsOpen: boolean;
  regSamples: any[]; regNumber: string; regFirst: string; regLast: string; regConsent: boolean; regBusy: boolean;
  refreshMessagesBusy: boolean; showPassword: boolean;
}

class App extends React.Component<{}, AppState> {
  private codeTimer: number | null = null;
  private searchTimer: number | null = null;
  constructor(props: {}) {
    super(props);
    this.state = {
      booting: true, role: 'guest', page: 'نمای کلی', token: authToken(), actorName: '', telegramName: '',
      student: null, needsFaceRefresh: false, faceReference: null,
      courses: [], sessions: [], classes: [], messages: [], adminOverview: null, adminTeachers: [], adminStudents: [], adminQuery: '', activeFaceModel: null,
      error: '', notice: '', noticeKind: 'success', busy: false, loginBusy: false,
      showCourseForm: false, showSessionForm: false, showTeacherForm: false, showStudentForm: false, showRosterAdd: false,
      selectedCourseId: null, selectedSessionId: null, detail: null, detailSettings: null, displayCode: null, roster: [], excuses: [], summaries: [], voices: [],
      features: [], rotatingEnabled: false, rotatingInterval: 45, channelChat: '', channelTitle: '', courseMessage: '', courseSettingsOpen: false,
      regSamples: [], regNumber: '', regFirst: '', regLast: '', regConsent: false, regBusy: false, refreshMessagesBusy: false, showPassword: false
    };
  }
  componentDidMount() {
    try { window.Telegram?.WebApp?.ready?.(); window.Telegram?.WebApp?.expand?.(); } catch (_) {}
    this.boot();
  }
  componentWillUnmount() { if (this.codeTimer) window.clearInterval(this.codeTimer); if (this.searchTimer) window.clearTimeout(this.searchTimer); }
  private setError = (error: any) => this.setState({ error: typeof error === 'string' ? error : (error?.message || 'خطای ناشناخته') });
  private flash = (notice: string, kind = 'success') => this.setState({ notice, noticeKind: kind, error: '' });
  private clearFlash = () => this.setState({ notice: '', error: '' });
  private async boot() {
    this.setState({ booting: true, error: '' });
    const token = authToken();
    if (token) {
      try {
        const me = await api<{ username: string; is_admin: boolean }>('/teacher/me');
        this.setState({ role: me.is_admin ? 'admin' : 'teacher', actorName: me.username, page: 'نمای کلی', token });
        if (me.is_admin) await this.loadAdminData(); else await this.loadTeacherData();
        this.setState({ booting: false }); return;
      } catch (_) { clearAuthToken(); }
    }
    if (window.Telegram?.WebApp?.initData) {
      try {
        const me = await api<any>('/me');
        if (!me.registered) {
          this.setState({ role: 'student', telegramName: me.telegram_name || window.Telegram?.WebApp?.initDataUnsafe?.user?.first_name || 'دانشجو', student: null, booting: false });
          return;
        }
        const student = me.student as Student;
        let faceReference: FaceReference | null = null;
        try { faceReference = await api<FaceReference>('/face-reference'); } catch (_) {}
        this.setState({ role: 'student', student, telegramName: `${student.first_name} ${student.last_name}`, actorName: `${student.first_name} ${student.last_name}`, faceReference, needsFaceRefresh: !!faceReference?.requires_reregistration, regNumber: student.student_number, regFirst: student.first_name, regLast: student.last_name, booting: false });
        await this.loadStudentData(); return;
      } catch (e) {
        this.setState({ role: 'guest', booting: false, error: `اتصال به حساب تلگرام ناموفق بود: ${(e as any).message}` }); return;
      }
    }
    this.setState({ role: 'guest', booting: false });
  }
  private async loadStudentData() {
    const results = await Promise.allSettled([api<StudentClass[]>('/my-classes'), api<AppMessage[]>('/messages')]);
    this.setState({
      classes: results[0].status === 'fulfilled' ? results[0].value : [],
      messages: results[1].status === 'fulfilled' ? results[1].value : []
    });
  }
  private async loadTeacherData() {
    const results = await Promise.allSettled([api<Course[]>('/teacher/courses'), api<TeacherSession[]>('/teacher/sessions')]);
    this.setState({ courses: results[0].status === 'fulfilled' ? results[0].value : [], sessions: results[1].status === 'fulfilled' ? results[1].value : [] });
  }
  private async loadAdminData() {
    const results = await Promise.allSettled([api('/admin/overview'), api<any[]>('/admin/teachers'), api<any[]>('/admin/students'), api<AppState['activeFaceModel']>('/face-model')]);
    this.setState({ adminOverview: results[0].status === 'fulfilled' ? results[0].value : null, adminTeachers: results[1].status === 'fulfilled' ? results[1].value : [], adminStudents: results[2].status === 'fulfilled' ? results[2].value : [], activeFaceModel: results[3].status === 'fulfilled' ? results[3].value : null });
  }
  private async login(event: any) {
    event.preventDefault(); this.setState({ loginBusy: true, error: '' });
    const data = new FormData(event.currentTarget);
    try {
      const result = await api<{ token: string; username: string; is_admin: boolean }>('/teacher/login', { method: 'POST', body: { username: String(data.get('username') || '').trim(), password: String(data.get('password') || '') } });
      saveAuthToken(result.token);
      this.setState({ token: result.token, actorName: result.username, role: result.is_admin ? 'admin' : 'teacher', page: 'نمای کلی', error: '' });
      if (result.is_admin) await this.loadAdminData(); else await this.loadTeacherData();
      this.flash(`خوش آمدی ${result.username}؛ ورود موفق بود.`);
    } catch (e) { this.setError(e); }
    finally { this.setState({ loginBusy: false }); }
  }
  private async logout() {
    if (this.state.role === 'student' && window.Telegram?.WebApp?.close) { window.Telegram.WebApp.close(); return; }
    try { if (authToken()) await api('/teacher/logout', { method: 'POST' }); } catch (_) {}
    clearAuthToken(); if (this.codeTimer) window.clearInterval(this.codeTimer);
    this.setState({ role: 'guest', token: '', actorName: '', page: 'نمای کلی', error: '', notice: '', detail: null, selectedSessionId: null });
  }
  private async refreshCurrent() {
    if (this.state.role === 'student') await this.loadStudentData();
    else if (this.state.role === 'teacher') await this.loadTeacherData();
    else if (this.state.role === 'admin') await this.loadAdminData();
  }
  private setPage(page: string) { this.setState({ page, error: '', notice: '' }); }
  private async openSession(sessionId: number) {
    this.setState({ selectedSessionId: sessionId, detail: null, detailSettings: null, displayCode: null, excuses: [], summaries: [], voices: [], error: '' });
    try {
      const [detail, settings, excuses, summaries, voices, display] = await Promise.all([
        api(`/teacher/sessions/${sessionId}`), api(`/teacher/sessions/${sessionId}/settings`).catch(() => ({})),
        api<ExcuseRequest[]>(`/teacher/sessions/${sessionId}/absence-excuses`).catch(() => []),
        api<SummaryRecord[]>(`/teacher/sessions/${sessionId}/summaries`).catch(() => []),
        api<VoiceRecord[]>(`/teacher/sessions/${sessionId}/voice-submissions`).catch(() => []),
        api(`/teacher/sessions/${sessionId}/display-code`).catch(() => null)
      ]);
      this.setState({ detail, detailSettings: settings, excuses, summaries, voices, displayCode: display });
      if (this.codeTimer) window.clearInterval(this.codeTimer);
      this.codeTimer = window.setInterval(async () => {
        if (!this.state.selectedSessionId) return;
        try { const displayCode = await api(`/teacher/sessions/${sessionId}/display-code`); this.setState({ displayCode }); } catch (_) {}
      }, 2500);
    } catch (e) { this.setError(e); }
  }
  private async refreshSessionData() {
    if (this.state.selectedSessionId) await this.openSession(this.state.selectedSessionId);
    await this.loadTeacherData();
  }
  private closeSessionDetail() { if (this.codeTimer) window.clearInterval(this.codeTimer); this.setState({ selectedSessionId: null, detail: null, displayCode: null }); }
  private async createCourse(event: any) {
    event.preventDefault(); const data = new FormData(event.currentTarget); this.setState({ busy: true, error: '' });
    try {
      await api('/teacher/courses', { method: 'POST', body: { course_code: String(data.get('course_code') || '').trim(), name: String(data.get('name') || '').trim() } });
      this.setState({ showCourseForm: false }); await this.loadTeacherData(); this.flash('درس جدید ایجاد شد.');
    } catch (e) { this.setError(e); } finally { this.setState({ busy: false }); }
  }
  private async createSession(event: any) {
    event.preventDefault(); const data = new FormData(event.currentTarget); const gpsRequired = data.get('gps_required') === 'on';
    const body: any = { course_id: Number(data.get('course_id')), duration_minutes: Number(data.get('duration_minutes') || 60), gps_required: gpsRequired, gps_skip_allowed: data.get('gps_skip_allowed') === 'on', radius: Number(data.get('radius') || 100) };
    if (gpsRequired) { body.latitude = Number(data.get('latitude')); body.longitude = Number(data.get('longitude')); }
    this.setState({ busy: true, error: '' });
    try {
      const result = await api<{ id: number; session_code: string }>('/teacher/sessions', { method: 'POST', body });
      this.setState({ showSessionForm: false }); await this.loadTeacherData(); await this.openSession(result.id); this.flash(`جلسه ساخته شد. کد ثابت جلسه: ${result.session_code}`);
    } catch (e) { this.setError(e); } finally { this.setState({ busy: false }); }
  }
  private async loadCourseTools(courseId: number) {
    this.setState({ selectedCourseId: courseId, roster: [], features: [], channelChat: '', channelTitle: '', courseSettingsOpen: true, error: '' });
    const [roster, features, channel] = await Promise.all([
      api<any[]>(`/teacher/courses/${courseId}/roster`).catch(() => []),
      api<FeatureSetting[]>(`/teacher/courses/${courseId}/feature-settings`).catch(() => []),
      api<any>(`/teacher/courses/${courseId}/channel`).catch(() => ({ chat_id: '', title: '' }))
    ]);
    const rotating = features.find(x => x.key === 'rotating_code');
    this.setState({ roster, features, channelChat: channel.chat_id || '', channelTitle: channel.title || '', rotatingEnabled: !!rotating?.settings?.enabled, rotatingInterval: Number(rotating?.settings?.interval_seconds || 45) });
  }
  private async saveCourseFeatures() {
    const id = this.state.selectedCourseId; if (!id) return;
    if (this.state.rotatingInterval < 30 || this.state.rotatingInterval > 60) { this.setError('بازه تغییر کد باید بین ۳۰ تا ۶۰ ثانیه باشد.'); return; }
    this.setState({ busy: true });
    try { await api(`/teacher/courses/${id}/feature-settings/rotating_code`, { method: 'PATCH', body: { settings: { enabled: this.state.rotatingEnabled, interval_seconds: this.state.rotatingInterval } } }); this.flash('تنظیم کد چرخشی این درس ذخیره شد.'); }
    catch (e) { this.setError(e); } finally { this.setState({ busy: false }); }
  }
  private async saveChannel(event: any) {
    event.preventDefault(); const id = this.state.selectedCourseId; if (!id) return;
    this.setState({ busy: true });
    try { await api(`/teacher/courses/${id}/channel`, { method: 'PUT', body: { chat_id: this.state.channelChat.trim() || null, title: this.state.channelTitle.trim() || null } }); this.flash('کانال اختصاصی این درس ذخیره شد.'); }
    catch (e) { this.setError(e); } finally { this.setState({ busy: false }); }
  }
  private async addRoster(event: any) {
    event.preventDefault(); const id = this.state.selectedCourseId; if (!id) return;
    const data = new FormData(event.currentTarget); const payload: any = { student_number: String(data.get('student_number') || '').trim(), first_name: String(data.get('first_name') || '').trim(), last_name: String(data.get('last_name') || '').trim() };
    if (String(data.get('telegram_id') || '').trim()) payload.telegram_id = Number(data.get('telegram_id'));
    this.setState({ busy: true });
    try { await api(`/teacher/courses/${id}/roster`, { method: 'POST', body: payload }); this.setState({ showRosterAdd: false }); const roster = await api<any[]>(`/teacher/courses/${id}/roster`); this.setState({ roster }); this.flash('دانشجو به دفتر درس اضافه شد.'); }
    catch (e) { this.setError(e); } finally { this.setState({ busy: false }); }
  }
  private async saveSessionSettings(event: any) {
    event.preventDefault(); const id = this.state.selectedSessionId; if (!id) return;
    const data = new FormData(event.currentTarget); const body: any = {
      gps_required: data.get('gps_required') === 'on', gps_skip_allowed: data.get('gps_skip_allowed') === 'on',
      radius: Number(data.get('radius') || 100), voice_message_enabled: data.get('voice_message_enabled') === 'on',
      summary_enabled: data.get('summary_enabled') === 'on', publish_audio: data.get('publish_audio') === 'on',
      publish_mode: String(data.get('publish_mode') || 'each'), retention_days: Number(data.get('retention_days') || 30)
    };
    if (String(data.get('latitude') || '').trim()) body.latitude = Number(data.get('latitude'));
    if (String(data.get('longitude') || '').trim()) body.longitude = Number(data.get('longitude'));
    this.setState({ busy: true }); try { await api(`/teacher/sessions/${id}/settings`, { method: 'PATCH', body }); await this.openSession(id); this.flash('تنظیمات جلسه ذخیره شد.'); }
    catch (e) { this.setError(e); } finally { this.setState({ busy: false }); }
  }
  private async manualAttendance(event: any) {
    event.preventDefault(); const id = this.state.selectedSessionId; if (!id) return;
    const data = new FormData(event.currentTarget); this.setState({ busy: true });
    try { await api(`/teacher/sessions/${id}/manual-attendance`, { method: 'POST', body: { student_number: String(data.get('student_number') || '').trim(), status: String(data.get('status') || 'present'), reason: String(data.get('reason') || '').trim() } }); await this.openSession(id); this.flash('وضعیت حضور به‌روزرسانی شد.'); }
    catch (e) { this.setError(e); } finally { this.setState({ busy: false }); }
  }
  private async reviewExcuse(id: number, status: 'approved' | 'rejected') {
    const review_note = window.prompt(status === 'approved' ? 'یادداشت تأیید (اختیاری)' : 'دلیل رد درخواست (اختیاری)', '') || '';
    this.setState({ busy: true }); try { await api(`/teacher/absence-excuses/${id}/review`, { method: 'POST', body: { status, review_note } }); await this.openSession(this.state.selectedSessionId!); this.flash(status === 'approved' ? 'غیبت موجه تأیید شد.' : 'درخواست رد شد.'); }
    catch (e) { this.setError(e); } finally { this.setState({ busy: false }); }
  }
  private async reviewSummary(id: number, status: 'reviewed' | 'needs_revision') {
    const review_note = window.prompt(status === 'reviewed' ? 'یادداشت استاد (اختیاری)' : 'توضیح برای بازبینی مجدد', '') || '';
    this.setState({ busy: true }); try { await api(`/teacher/summaries/${id}/review`, { method: 'POST', body: { status, review_note } }); const summaries = await api<SummaryRecord[]>(`/teacher/sessions/${this.state.selectedSessionId}/summaries`); this.setState({ summaries }); this.flash('بررسی خلاصه ثبت شد.'); }
    catch (e) { this.setError(e); } finally { this.setState({ busy: false }); }
  }
  private async reviewVoice(id: number, status: 'reviewed' | 'rejected') {
    const review_note = window.prompt('یادداشت بازبینی (اختیاری)', '') || '';
    this.setState({ busy: true }); try { await api(`/teacher/voice/${id}/review`, { method: 'POST', body: { status, review_note } }); const voices = await api<VoiceRecord[]>(`/teacher/sessions/${this.state.selectedSessionId}/voice-submissions`); this.setState({ voices }); this.flash('وضعیت ویس ثبت شد.'); }
    catch (e) { this.setError(e); } finally { this.setState({ busy: false }); }
  }
  private async endSession() {
    const id = this.state.selectedSessionId; if (!id || !window.confirm('جلسه را پایان می‌دهی؟ دانشجویان دفتر درس که رکوردی ندارند غایب می‌شوند و اعلان دریافت می‌کنند.')) return;
    this.setState({ busy: true }); try { await api(`/teacher/sessions/${id}/end`, { method: 'POST' }); await this.openSession(id); await this.loadTeacherData(); this.flash('جلسه پایان یافت و غیبت‌های باقیمانده ثبت شدند.'); }
    catch (e) { this.setError(e); } finally { this.setState({ busy: false }); }
  }
  private async uploadBoardPhoto(event: any) {
    const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; const id = this.state.selectedSessionId; if (!file || !id) return;
    this.setState({ busy: true }); try { await fileUpload(`/teacher/sessions/${id}/board-photo`, file); this.flash('عکس تخته ذخیره شد.'); }
    catch (e) { this.setError(e); } finally { this.setState({ busy: false }); }
  }
  private async registerStudent(event: any) {
    event.preventDefault(); const { regSamples, regNumber, regFirst, regLast, regConsent, needsFaceRefresh } = this.state;
    if (regSamples.length < 3 || regSamples.length > 5) { this.setError('برای ثبت چهره ۳ تا ۵ نمونهٔ باکیفیت لازم است.'); return; }
    if (!regConsent) { this.setError('برای ذخیرهٔ بردار ویژگی چهره باید رضایت بدهی.'); return; }
    const models = new Set(regSamples.map(s => s.model_name)); const dims = new Set(regSamples.map(s => s.dimensions));
    if (models.size !== 1 || dims.size !== 1) { this.setError('نمونه‌ها با مدل یکسان نیستند. دوباره ثبت کن.'); return; }
    this.setState({ regBusy: true, error: '' });
    try {
      const payload = { consent: true, face_model: regSamples[0].model_name, face_embeddings: regSamples.map(s => s.embedding) };
      if (needsFaceRefresh) await api('/face-reference', { method: 'POST', body: payload });
      else await api('/register', { method: 'POST', body: { ...payload, student_number: digitsOnly(regNumber), first_name: regFirst.trim(), last_name: regLast.trim() } });
      const me = await api<any>('/me'); const faceReference = await api<FaceReference>('/face-reference');
      this.setState({ student: me.student, faceReference, needsFaceRefresh: !!faceReference.requires_reregistration, regSamples: [], regConsent: false, page: 'نمای کلی', error: '' });
      await this.loadStudentData(); this.flash('ثبت چهره و اطلاعات با موفقیت انجام شد.');
    } catch (e) { this.setError(e); }
    finally { this.setState({ regBusy: false }); }
  }
  private async processRegistrationFiles(event: any) {
    const files: File[] = Array.from(event.currentTarget.files || []); event.currentTarget.value = '';
    if (!files.length) return;
    const remaining = 5 - this.state.regSamples.length;
    if (remaining <= 0) { this.setError('حداکثر پنج نمونه مجاز است.'); return; }
    this.setState({ regBusy: true, error: '' }); let samples = [...this.state.regSamples]; let failures: string[] = [];
    for (const file of files.slice(0, remaining)) {
      try {
        const sample = await extractFace(file);
        if (samples.length && (samples[0].model_name !== sample.model_name || samples[0].dimensions !== sample.dimensions)) throw new Error('مدل نمونه با قبلی‌ها یکسان نیست.');
        samples.push(sample); this.setState({ regSamples: [...samples] });
      } catch (e) { failures.push(`${file.name}: ${(e as any).message}`); }
    }
    this.setState({ regSamples: samples, regBusy: false });
    if (failures.length) this.setError(failures.join(' | ')); else this.flash(`${samples.length} نمونهٔ مرجع روی دستگاه آماده شد. عکس خام ارسال نشده است.`);
  }
  private async refreshMessages() {
    this.setState({ refreshMessagesBusy: true }); try { const messages = await api<AppMessage[]>('/messages'); this.setState({ messages }); }
    catch (e) { this.setError(e); } finally { this.setState({ refreshMessagesBusy: false }); }
  }
  private async searchAdminStudents(event?: any) {
    if (event) event.preventDefault(); const q = this.state.adminQuery.trim();
    try { const rows = await api<any[]>(`/admin/students${q ? `?q=${encodeURIComponent(q)}` : ''}`); this.setState({ adminStudents: rows }); }
    catch (e) { this.setError(e); }
  }
  private async createAdminTeacher(event: any) {
    event.preventDefault(); const data = new FormData(event.currentTarget); this.setState({ busy: true });
    try { await api('/admin/teachers', { method: 'POST', body: { username: String(data.get('username') || '').trim(), password: String(data.get('password') || '') } }); this.setState({ showTeacherForm: false }); await this.loadAdminData(); this.flash('حساب استاد ساخته شد.'); }
    catch (e) { this.setError(e); } finally { this.setState({ busy: false }); }
  }
  private async createAdminStudent(event: any) {
    event.preventDefault(); const data = new FormData(event.currentTarget); const number = String(data.get('student_number') || '').trim();
    const student = this.state.adminStudents.find(s => String(s.student_number) === number);
    if (student) { this.flash('این دانشجو از قبل وجود دارد؛ از جست‌وجو برای ویرایش یا مسدودسازی استفاده کن.', 'warning'); return; }
    this.flash('دانشجوها از ثبت‌نام تلگرامی یا دفتر درس وارد سامانه می‌شوند. از بخش دفتر درس استاد برای افزودن دانشجوی ثبت‌نام‌نشده استفاده کن.', 'info');
    this.setState({ showStudentForm: false });
  }
  private async mutateAdminTeacher(id: number, action: 'active' | 'delete', active?: boolean) {
    if (action === 'delete' && !window.confirm('حساب این استاد حذف شود؟ درس‌ها و سوابق وابسته را بررسی کن.')) return;
    try { if (action === 'active') await api(`/admin/teachers/${id}`, { method: 'PATCH', body: { active } }); else await api(`/admin/teachers/${id}`, { method: 'DELETE' }); await this.loadAdminData(); this.flash('اطلاعات استاد به‌روزرسانی شد.'); }
    catch (e) { this.setError(e); }
  }
  private async mutateAdminStudent(id: number, action: 'ban' | 'delete', current?: boolean) {
    if (action === 'delete' && !window.confirm('حساب دانشجو و داده‌های وابسته حذف شوند؟ این عمل برگشت‌پذیر نیست.')) return;
    try {
      if (action === 'ban') await api(`/admin/students/${id}/ban`, { method: 'POST', body: { banned: !current, reason: 'تغییر از پنل مدیریت حاضرینو' } });
      else await api(`/admin/students/${id}`, { method: 'DELETE' });
      await this.loadAdminData(); this.flash('اطلاعات دانشجو به‌روزرسانی شد.');
    } catch (e) { this.setError(e); }
  }
  private async submitStudentExcuse(sessionId: number, event: any) {
    event.preventDefault(); const data = new FormData(event.currentTarget);
    try { await api(`/absences/${sessionId}/excuse`, { method: 'POST', body: { reason: String(data.get('reason') || '').trim() } }); await this.refreshMessages(); this.flash('درخواست غیبت موجه ثبت شد و برای استاد ارسال شد.'); }
    catch (e) { this.setError(e); }
  }
  private renderGuest() {
    const tg = !!window.Telegram?.WebApp?.initData;
    return <div className="auth-screen"><div className="auth-backdrop"/><div className="auth-layout"><section className="auth-brand-panel"><BrandMark/><div className="auth-brand-text"><span className="eyebrow">مدیریت هوشمند کلاس</span><h1>حاضرینو</h1><p>حضور و غیاب، بدون پیچیدگی؛ با تمرکز روی آموزش.</p></div><div className="auth-visual"><div className="visual-ring ring-one"/><div className="visual-ring ring-two"/><div className="visual-orbit"><div className="orbit-dot dot-one"/><div className="orbit-dot dot-two"/><div className="orbit-dot dot-three"/></div><div className="visual-core"><span className="core-check"><Icon name="check" size={30}/></span><strong>حاضر!</strong><small>ثبت حضور هوشمند</small></div><div className="floating-stat floating-one"><span className="floating-icon"><Icon name="shield"/></span><div><b>امن و مطمئن</b><small>حفظ حریم خصوصی</small></div></div><div className="floating-stat floating-two"><span className="floating-icon green"><Icon name="clock"/></span><div><b>سریع و ساده</b><small>چند مرحله تا حضور</small></div></div></div><div className="auth-footnote">ساخته‌شده برای کلاس‌های منظم‌تر <span>✦</span></div></section><section className="auth-form-panel"><div className="mobile-brand"><BrandMark/><b>حاضرینو</b></div><div className="auth-heading"><span className="eyebrow">خوش برگشتی</span><h2>ورود به پنل</h2><p>برای ادامه، اطلاعات حساب سازمانی خودت را وارد کن.</p></div><StatusBar message={this.state.error} kind="error"/><form className="form-stack" onSubmit={(e:any)=>this.login(e)}><Field label="نام کاربری"><div className="input-icon"><Icon name="user" size={18}/><input required name="username" autoComplete="username" placeholder="مثلاً dr_ahmadi" dir="ltr"/></div></Field><Field label="رمز عبور"><div className="input-icon"><Icon name="lock" size={18}/><input required name="password" type={this.state.showPassword?'text':'password'} autoComplete="current-password" placeholder="رمز عبور حساب" dir="ltr"/><button type="button" className="icon-button" onClick={()=>this.setState({showPassword:!this.state.showPassword})}><Icon name="eye" size={17}/></button></div></Field><div className="auth-options"><span><Icon name="shield" size={15}/> اتصال امن</span><span>دسترسی محدود بر اساس نقش</span></div><Button type="submit" disabled={this.state.loginBusy} className="full auth-submit">{this.state.loginBusy?<span className="spinner"/>:<Icon name="arrow" size={18}/>} ورود به حاضرینو</Button></form><div className="auth-divider"><span>یا</span></div>{tg?<div className="telegram-notice"><Icon name="phone"/><div><b>حساب دانشجویی</b><p>برای حضور یا مشاهده کلاس‌ها، از بخش دانشجویی داخل مینی‌اپ تلگرام استفاده کن.</p></div></div>:<div className="telegram-notice"><Icon name="phone"/><div><b>ورود دانشجوها</b><p>دانشجوها با بازکردن ربات تلگرام و تأیید هویت وارد حساب خود می‌شوند.</p></div></div>}<p className="auth-legal">با ورود، استفاده از سامانه مطابق ضوابط دانشگاه انجام می‌شود.</p></section></div></div>;
  }
  private renderRegistration() {
    const count = this.state.regSamples.length;
    return <div className="registration-page"><header className="registration-header"><BrandMark/><div><b>حاضرینو</b><small>ثبت‌نام دانشجو</small></div><span className="role-chip">حساب تلگرام متصل است <Icon name="checkCircle" size={15}/></span></header><main className="registration-main"><div className="registration-copy"><span className="eyebrow">شروع ساده، یک‌بار برای همیشه</span><h1>به حاضرینو خوش آمدی، <em>{this.state.telegramName || 'دانشجو'}!</em></h1><p>اطلاعاتت را ثبت کن تا حضور در کلاس‌های بعدی فقط چند مرحله زمان ببرد.</p><div className="privacy-note"><span><Icon name="shield" size={22}/></span><div><b>چهره روی همین دستگاه پردازش می‌شود</b><p>عکس خام مرجع ارسال نمی‌شود؛ فقط بردار ویژگی چهره برای تطبیق ذخیره می‌شود.</p></div></div><div className="step-list"><div className="step-line"><b>۱</b><div><strong>تکمیل مشخصات</strong><small>نام و شماره دانشجویی</small></div></div><div className="step-line"><b>۲</b><div><strong>ثبت نمونه‌های چهره</strong><small>۳ تا ۵ عکس واضح و روبه‌رو</small></div></div><div className="step-line"><b>۳</b><div><strong>آمادهٔ حضور</strong><small>ورود به کلاس با کد جلسه</small></div></div></div></div><section className="registration-card"><div className="card-heading"><div><span className="eyebrow">گام اول از دو گام</span><h2>{this.state.needsFaceRefresh?'به‌روزرسانی چهره':'ساخت حساب دانشجویی'}</h2></div><span className="step-pill">{count}/۵ نمونه</span></div>{this.state.error&&<StatusBar message={this.state.error} kind="error"/>}<form className="form-stack" onSubmit={(e:any)=>this.registerStudent(e)}><div className="form-grid two"><Field label="نام"><input name="first" required value={this.state.regFirst} disabled={this.state.needsFaceRefresh} onChange={(e:any)=>this.setState({regFirst:e.target.value})} placeholder="نام"/></Field><Field label="نام خانوادگی"><input name="last" required value={this.state.regLast} disabled={this.state.needsFaceRefresh} onChange={(e:any)=>this.setState({regLast:e.target.value})} placeholder="نام خانوادگی"/></Field></div><Field label="شماره دانشجویی"><div className="input-icon"><Icon name="graduation" size={18}/><input value={this.state.regNumber} disabled={this.state.needsFaceRefresh} onChange={(e:any)=>this.setState({regNumber:digitsOnly(e.target.value).slice(0,20)})} required inputMode="numeric" placeholder="شماره دانشجویی" dir="ltr"/></div></Field><div className="upload-zone"><input id="face-files" className="file-input-hidden" type="file" accept="image/*" capture="user" multiple disabled={this.state.regBusy||count>=5} onChange={(e:any)=>this.processRegistrationFiles(e)}/><label htmlFor="face-files" className="upload-label"><span className="upload-icon"><Icon name="camera" size={24}/></span><b>{this.state.regBusy?'در حال پردازش روی دستگاه…':'افزودن عکس‌های چهره'}</b><small>JPEG یا PNG · مجموعاً ۳ تا ۵ نمونه</small><span className="upload-button"><Icon name="plus" size={16}/> انتخاب تصویر</span></label></div>{count>0&&<div className="face-samples-grid">{this.state.regSamples.map((sample:any,i:number)=><div className="face-sample" key={i}><img src={sample.preview}/><span className="sample-check"><Icon name="check" size={13}/></span><small>نمونه {formatNumber(i+1)}</small><button type="button" aria-label="حذف نمونه" onClick={()=>this.setState({regSamples:this.state.regSamples.filter((_:any,j:number)=>j!==i)})}><Icon name="close" size={13}/></button></div>)}</div>}<div className="sample-progress"><div><span>نمونه‌های آماده</span><b>{formatNumber(count)} از ۳ تا ۵</b></div><div className="progress-track"><i style={{width:`${Math.min(100,count/5*100)}%`}}/></div><small>{count<3?'حداقل سه نمونهٔ باکیفیت لازم است.':count<5?'می‌توانی نمونه‌های بیشتری برای پوشش نور و زاویه اضافه کنی.':'تعداد نمونه‌ها کامل است.'}</small></div><label className="consent-check"><input type="checkbox" checked={this.state.regConsent} onChange={(e:any)=>this.setState({regConsent:e.target.checked})}/><span>با ذخیرهٔ بردار ویژگی زیست‌سنجی چهره برای احراز حضور موافقم. عکس خام مرجع به سرور ارسال نمی‌شود.</span></label><Button type="submit" disabled={this.state.regBusy||count<3||!this.state.regConsent||!this.state.regFirst.trim()||!this.state.regLast.trim()||(!this.state.needsFaceRefresh&&!this.state.regNumber.trim())} className="full">{this.state.regBusy?<span className="spinner"/>:null}{this.state.needsFaceRefresh?'ثبت چهرهٔ جدید':'تکمیل ثبت‌نام'} <Icon name="arrow"/></Button></form></section></main><footer className="registration-footer"><span>حاضرینو <i>·</i> حریم خصوصی تو مهم است</span><span><Icon name="lock" size={14}/> اتصال امن تلگرام</span></footer></div>;
  }
  private renderShell(content: any) {
    const items = navItems[this.state.role] || [];
    const student = this.state.student;
    const name = this.state.role === 'student' ? `${student?.first_name || ''} ${student?.last_name || ''}`.trim() : this.state.actorName;
    const unread = this.state.messages.filter(m => m.source === 'notification' && !m.read_at).length;
    return <div className="app-shell"><aside className="sidebar"><div className="sidebar-brand"><BrandMark/><span><b>حاضرینو</b><small>سامانه هوشمند حضور</small></span></div><div className="workspace-switch"><div className="workspace-avatar">{this.state.role==='admin'?<Icon name="shield"/>:this.state.role==='teacher'?<Icon name="graduation"/>:<Icon name="user"/>}</div><div><small>محیط کار</small><b>{this.state.role==='admin'?'مدیریت سامانه':this.state.role==='teacher'?'پنل استاد':'پنل دانشجو'}</b></div><Icon name="down" size={15}/></div><div className="nav-caption">منوی اصلی</div><nav className="side-nav">{items.map(item=><button key={item.label} aria-label={item.label} title={item.label} className={'nav-link '+(this.state.page===item.label?'active':'')} onClick={()=>this.setPage(item.label)}><Icon name={item.icon} size={19}/><span>{item.label}</span>{item.label==='پیام‌ها'&&unread>0?<em>{formatNumber(unread)}</em>:null}{this.state.page===item.label?<i/>:null}</button>)}</nav>{this.state.role==='teacher'&&<div className="sidebar-tip"><div className="tip-glyph"><Icon name="spark" size={20}/></div><b>شروع یک جلسهٔ تازه</b><p>کد حضور بساز و کلاس را منظم‌تر شروع کن.</p><button onClick={()=>{this.setPage('جلسه‌ها');this.setState({showSessionForm:true});}}><Icon name="plus" size={16}/> ایجاد جلسه</button></div>}<div className="sidebar-bottom"><div className="sidebar-help"><span><Icon name="info" size={17}/></span><div><b>نیاز به راهنمایی داری؟</b><small>راهنمای استفاده از حاضرینو</small></div><Icon name="chevron" size={15}/></div><button className="profile-strip" onClick={()=>this.setPage(this.state.role==='student'?'حساب کاربری':'نمای کلی')}><span className="profile-avatar">{initials(name)}</span><span className="profile-meta"><b>{name || 'کاربر حاضرینو'}</b><small>{this.state.role==='admin'?'مدیر سامانه':this.state.role==='teacher'?'استاد':'دانشجو'}</small></span><button className="logout-mini" title="خروج" onClick={(e:any)=>{e.stopPropagation();this.logout();}}><Icon name="logout" size={18}/></button></button></div></aside><div className="main-column"><header className="topbar"><div className="topbar-left"><div className="mobile-brand"><BrandMark/><b>حاضرینو</b></div><div className="breadcrumb"><span>حاضرینو</span><Icon name="chevron" size={14}/><b>{this.state.page}</b></div></div><div className="topbar-actions"><button className="top-icon-btn compact-logout" aria-label="خروج از حساب" title="خروج از حساب" onClick={()=>this.logout()}><Icon name="logout" size={19}/></button><div className="date-pill"><Icon name="calendar" size={16}/><span>{new Date().toLocaleDateString('fa-IR',{weekday:'long',day:'numeric',month:'long'})}</span></div><button className="top-icon-btn" title="بازخوانی" onClick={()=>this.refreshCurrent()}><Icon name="refresh" size={19}/></button><button className="top-icon-btn notification-btn" title="پیام‌ها" onClick={()=>this.setPage(this.state.role==='student'?'پیام‌ها':'پیام‌رسانی')}><Icon name="bell" size={19}/>{unread>0?<i/>:null}</button><div className="top-user"><span className="profile-avatar small">{initials(name)}</span><div><b>{name || 'کاربر حاضرینو'}</b><small>{this.state.role==='admin'?'مدیر':this.state.role==='teacher'?'استاد':'دانشجو'}</small></div></div></div></header><main className="content-area">{(this.state.notice||this.state.error)&&<StatusBar message={this.state.error||this.state.notice} kind={this.state.error?'error':this.state.noticeKind} onClose={this.clearFlash}/ >}{content}</main><footer className="app-footer"><span>© حاضرینو {new Date().getFullYear().toLocaleString('fa-IR')} · همهٔ حقوق محفوظ است.</span><span><Icon name="shield" size={14}/> داده‌ها فقط برای مدیریت حضور و غیاب استفاده می‌شوند.</span></footer></div></div>;
  }
  private renderStudent() {
    const name = this.state.student?.first_name || this.state.telegramName || 'دانشجو';
    const liveClasses = this.state.classes.filter(c=>c.session_active);
    const attended = this.state.classes.filter(c=>['present','late','excused_absence'].includes(c.status)).length;
    const activeTab = this.state.page;
    const startAttendance = <Button onClick={()=>this.setState({selectedSessionId:-1})}><Icon name="camera"/> ثبت حضور جدید</Button>;
    if (activeTab === 'کلاس‌های من') return <div className="jsx-fragment"><SectionTitle title="کلاس‌های من" subtitle="جلسه‌ها و وضعیت ثبت حضور درس‌هایی که عضو آن‌ها هستی." action={startAttendance}/>{this.state.classes.length===0?<EmptyState icon="book" title="هنوز کلاسی نداری" description="وقتی استاد تو را به دفتر درس اضافه کند، کلاس‌ها اینجا نمایش داده می‌شوند."/>:<div className="class-grid">{this.state.classes.map((c,i)=><StudentClassCard key={`${c.course_id}-${c.session_id}-${i}`} item={c} onJoin={()=>this.setState({selectedSessionId:-1})}/>)}</div>}</div>;
    if (activeTab === 'پیام‌ها') return this.renderMessages();
    if (activeTab === 'حساب کاربری') return <div className="jsx-fragment"><SectionTitle title="حساب کاربری" subtitle="اطلاعات ثبت‌شده و وضعیت امنیت حساب تلگرام."/><div className="profile-page-card"><div className="profile-large-avatar">{initials(`${this.state.student?.first_name} ${this.state.student?.last_name}`)}</div><div className="profile-large-info"><h3>{this.state.student?.first_name} {this.state.student?.last_name}</h3><p>شماره دانشجویی: <b dir="ltr">{this.state.student?.student_number}</b></p><Badge value={this.state.needsFaceRefresh?'needs_revision':'approved'}/></div><div className="profile-information"><div><span>نوع ورود</span><b>Telegram Mini App</b></div><div><span>وضعیت چهره</span><b>{this.state.needsFaceRefresh?'نیازمند ثبت مجدد':'ثبت‌شده'}</b></div><div><span>تعداد درس‌های مرتبط</span><b>{formatNumber(new Set(this.state.classes.map(c=>c.course_id)).size)}</b></div></div>{this.state.needsFaceRefresh&&<Button onClick={()=>this.setPage('تکمیل چهره')}><Icon name="camera"/> ثبت مجدد چهره</Button>}</div><div className="privacy-note wide"><span><Icon name="shield" size={22}/></span><div><b>حریم خصوصی چهره</b><p>تصویر خام مرجع داخل مرورگر پردازش می‌شود. بردار ویژگی چهره برای تطبیق در سامانه نگه‌داری می‌شود. در صورت درخواست حذف حساب، با پشتیبانی سامانه هماهنگ کن.</p></div></div></div>;
    if (activeTab === 'تکمیل چهره') return this.renderRegistration();
    return <div className="jsx-fragment"><div className="welcome-banner student-welcome"><div className="welcome-content"><span className="eyebrow">داشبورد دانشجویی</span><h1>سلام {name}، <span>خوش اومدی!</span> <span className="wave">✦</span></h1><p>امروز رو با خیال راحت شروع کن؛ وضعیت کلاس‌ها و حضورت همیشه در دسترس توست.</p><div className="welcome-actions"><Button onClick={()=>this.setState({selectedSessionId:-1})}><Icon name="camera"/> ثبت حضور در کلاس</Button><button className="subtle-action" onClick={()=>this.setPage('کلاس‌های من')}>مشاهدهٔ کلاس‌ها <Icon name="arrow" size={16}/></button></div></div><div className="welcome-art student-art"><div className="art-orbit art-orbit-one"/><div className="art-orbit art-orbit-two"/><div className="art-calendar"><div className="calendar-head"><i/><i/><i/></div><div className="calendar-label">حضور امروز</div><div className="calendar-date">{new Date().getDate().toLocaleString('fa-IR')}</div><div className="calendar-check"><Icon name="check" size={16}/> آماده‌ای؟</div></div><span className="art-float float-check"><Icon name="checkCircle" size={20}/></span><span className="art-float float-star"><Icon name="spark" size={20}/></span></div></div><div className="stat-grid three"><StatCard title="کلاس‌های فعال" value={formatNumber(liveClasses.length)} note="جلسه‌های در جریان" icon="calendar" tone="blue"/><StatCard title="درس‌های من" value={formatNumber(new Set(this.state.classes.map(c=>c.course_id)).size)} note="درس‌های مرتبط با حساب" icon="book" tone="violet"/><StatCard title="سوابق ثبت‌شده" value={formatNumber(attended)} note="حضور، تأخیر یا غیبت موجه" icon="checkCircle" tone="green"/></div><div className="dashboard-grid student-dashboard-grid"><section className="panel"><SectionTitle title="جلسه‌های فعال" subtitle="برای شروع، کد جلسه را از استاد بگیر." action={<button className="text-link" onClick={()=>this.setPage('کلاس‌های من')}>همه کلاس‌ها <Icon name="arrow" size={15}/></button>}/>{liveClasses.length===0?<EmptyState icon="calendar" title="جلسهٔ فعالی دیده نمی‌شود" description="اگر استاد جلسه‌ای باز کند و نام تو در دفتر درس باشد، از اینجا وارد می‌شوی." action={<Button kind="secondary" onClick={()=>this.setState({selectedSessionId:-1})}>واردکردن کد جلسه</Button>}/>:<div className="compact-class-list">{liveClasses.slice(0,4).map((c,i)=><StudentClassRow key={`${c.course_id}-${c.session_id}-${i}`} item={c} onJoin={()=>this.setState({selectedSessionId:-1})}/>)}</div>}</section><section className="panel messages-preview"><SectionTitle title="آخرین پیام‌ها" subtitle="اطلاعیه‌ها و وضعیت درخواست‌ها" action={<button className="text-link" onClick={()=>this.setPage('پیام‌ها')}>مشاهده همه <Icon name="arrow" size={15}/></button>}/>{this.state.messages.length===0?<EmptyState icon="message" title="پیامی نداری" description="درخواست‌ها و اطلاعیه‌های درس اینجا قرار می‌گیرند."/>:<div className="preview-list">{this.state.messages.slice(0,3).map(m=><div className="preview-message" key={`${m.source}-${m.id}`}><span className={'preview-message-icon '+(m.kind==='excuse_result'?'green':'blue')}><Icon name={m.kind==='absence_excuse_prompt'?'alert':'message'} size={18}/></span><div><b>{m.kind==='absence_excuse_prompt'?'درخواست غیبت موجه':m.kind==='excuse_result'?'نتیجه درخواست':'پیام سامانه'}</b><p>{m.body}</p><small>{new Date(m.created_at*1000).toLocaleDateString('fa-IR')}</small></div></div>)}</div>}</section></div>{this.state.needsFaceRefresh&&<div className="warning-panel"><Icon name="alert"/><div><b>ثبت چهره نیاز به به‌روزرسانی دارد</b><p>نسخهٔ مدل تغییر کرده است. پیش از ثبت حضور، ۳ تا ۵ نمونهٔ جدید از چهره ثبت کن.</p></div><Button kind="secondary" onClick={()=>this.setPage('تکمیل چهره')}>ثبت مجدد</Button></div>}</div>;
  }
  private renderMessages() {
    return <div className="jsx-fragment"><SectionTitle title="پیام‌ها و اعلان‌ها" subtitle="درخواست‌های مربوط به حضور، پیام استاد و نتیجهٔ بررسی‌ها." action={<Button kind="secondary" onClick={()=>this.refreshMessages()} disabled={this.state.refreshMessagesBusy}><Icon name="refresh"/> به‌روزرسانی</Button>}/>{this.state.messages.length===0?<EmptyState icon="message" title="صندوق پیام خالی است" description="اعلان‌ها و پاسخ درخواست‌های غیبت موجه در همین صفحه نمایش داده می‌شوند."/>:<div className="message-list">{this.state.messages.map((m)=><article className="message-card" key={`${m.source}-${m.id}`}><div className={'message-type-icon '+(m.kind==='absence_excuse_prompt'?'amber':m.kind==='excuse_result'?'green':'blue')}><Icon name={m.kind==='absence_excuse_prompt'?'alert':m.kind==='excuse_result'?'checkCircle':'message'} size={20}/></div><div className="message-content"><div className="message-card-top"><div><b>{m.kind==='absence_excuse_prompt'?'درخواست توضیح غیبت':m.kind==='excuse_result'?'نتیجهٔ درخواست غیبت':m.kind==='excuse_submitted'?'درخواست ثبت شد':m.source==='teacher'?'پیام استاد':'اعلان حاضرینو'}</b><small>{new Date(m.created_at*1000).toLocaleString('fa-IR')}</small></div>{m.excuse_request&&<Badge value={m.excuse_request.status}/>}</div><p>{m.body}</p>{m.kind==='absence_excuse_prompt'&&m.session_id&&<div className="excuse-inline">{m.excuse_request?<div className="excuse-current"><Badge value={m.excuse_request.status}/><p><b>دلیل ثبت‌شده:</b> {m.excuse_request.reason}</p></div>:<form onSubmit={(e:any)=>this.submitStudentExcuse(m.session_id!,e)} className="excuse-form"><Field label="دلیل غیبت"><textarea name="reason" rows={3} minLength={10} maxLength={3000} required placeholder="دلیل غیبت را با بیان خودت بنویس (حداقل ۱۰ نویسه)…"/></Field><Button type="submit"><Icon name="send" size={16}/> ارسال درخواست غیبت موجه</Button></form>}</div>}</div></article>)}</div>}</div>;
  }
  private renderTeacher() {
    if (this.state.page === 'درس‌ها') return this.renderCourses();
    if (this.state.page === 'جلسه‌ها') return this.renderSessions();
    if (this.state.page === 'پیام‌رسانی') return this.renderTeacherMessaging();
    const active = this.state.sessions.filter(isLive).length;
    const totalPresent = this.state.sessions.reduce((n,s)=>n+(s.present_count||0),0);
    return <div className="jsx-fragment"><div className="welcome-banner teacher-welcome"><div className="welcome-content"><span className="eyebrow">پنل آموزشی</span><h1>سلام استاد {this.state.actorName}، <span>وقت بخیر!</span></h1><p>مدیریت کلاس‌ها و حضور دانشجوها، همه در یک نگاه.</p><div className="welcome-actions"><Button onClick={()=>{this.setPage('جلسه‌ها');this.setState({showSessionForm:true});}}><Icon name="plus"/> ساخت جلسهٔ جدید</Button><button className="subtle-action" onClick={()=>this.setPage('درس‌ها')}>مدیریت درس‌ها <Icon name="arrow" size={16}/></button></div></div><div className="welcome-art teacher-art"><div className="teacher-art-orbit"/><div className="teacher-board"><div className="board-top"><i/><i/><i/></div><div className="board-line line-lg"/><div className="board-line line-sm"/><div className="board-line line-md"/><div className="board-check"><Icon name="check" size={20}/></div></div><span className="art-float teacher-float-one"><Icon name="users" size={19}/></span><span className="art-float teacher-float-two"><Icon name="calendar" size={19}/></span></div></div><div className="stat-grid four"><StatCard title="درس‌های من" value={formatNumber(this.state.courses.length)} note="درس‌های ایجادشده" icon="book" tone="blue"/><StatCard title="جلسه‌های فعال" value={formatNumber(active)} note="در حال ثبت حضور" icon="calendar" tone="green"/><StatCard title="ثبت‌های حضور" value={formatNumber(totalPresent)} note="مجموع حضور و تأخیر در جلسه‌های اخیر" icon="users" tone="violet"/><StatCard title="کل جلسات" value={formatNumber(this.state.sessions.length)} note="آخرین ۳۰ جلسه" icon="chart" tone="amber"/></div><div className="dashboard-grid teacher-dashboard-grid"><section className="panel"><SectionTitle title="جلسه‌های اخیر" subtitle="برای دیدن فهرست و مدیریت حضور، جلسه را باز کن." action={<button className="text-link" onClick={()=>this.setPage('جلسه‌ها')}>همه جلسه‌ها <Icon name="arrow" size={15}/></button>}/>{this.state.sessions.length===0?<EmptyState icon="calendar" title="هنوز جلسه‌ای نساختی" description="از دکمهٔ ساخت جلسه شروع کن؛ کد حضور به صورت خودکار ساخته می‌شود." action={<Button onClick={()=>{this.setPage('جلسه‌ها');this.setState({showSessionForm:true});}}><Icon name="plus"/> ساخت جلسه</Button>}/>:<div className="compact-class-list">{this.state.sessions.slice(0,5).map(s=><div className="session-row" key={s.id}><div className="course-avatar indigo"><Icon name="calendar" size={19}/></div><div className="session-row-main"><b>{s.course_name}</b><small>{s.start} · {s.active?'در جریان':'پایان‌یافته'}</small></div><div className="session-row-side"><Badge value={s.active?'approved':'not_marked'}/><b>{formatNumber(s.present_count)} نفر</b></div><Button size="small" kind="ghost" onClick={()=>this.openSession(s.id)}><Icon name="chevron"/></Button></div>)}</div>}</section><section className="panel quick-panel"><SectionTitle title="دسترسی سریع" subtitle="کارهای پرکاربرد روزانه"/><button className="quick-action" onClick={()=>{this.setPage('درس‌ها');this.setState({showCourseForm:true});}}><span className="quick-icon blue"><Icon name="book"/></span><span><b>ساخت درس جدید</b><small>تعریف کلاس و دفتر دانشجو</small></span><Icon name="chevron"/></button><button className="quick-action" onClick={()=>{this.setPage('جلسه‌ها');this.setState({showSessionForm:true});}}><span className="quick-icon green"><Icon name="calendar"/></span><span><b>شروع حضور و غیاب</b><small>ساخت کد جلسه و پروژکتور</small></span><Icon name="chevron"/></button><button className="quick-action" onClick={()=>this.setPage('پیام‌رسانی')}><span className="quick-icon violet"><Icon name="send"/></span><span><b>ارسال پیام به کلاس</b><small>اطلاع‌رسانی به دانشجوها</small></span><Icon name="chevron"/></button></section></div>{this.state.selectedSessionId!==null&&this.renderSessionDetail()}</div>;
  }
  private renderCourses() {
    return <div className="jsx-fragment"><SectionTitle title="مدیریت درس‌ها" subtitle="برای هر درس دفتر دانشجویان، کانال گزارش و قابلیت‌های اختصاصی را تنظیم کن." action={<Button onClick={()=>this.setState({showCourseForm:!this.state.showCourseForm})}><Icon name="plus"/> ایجاد درس</Button>}/>{this.state.showCourseForm&&<form className="panel form-panel" onSubmit={(e:any)=>this.createCourse(e)}><div className="panel-heading"><h3>درس جدید</h3><button type="button" className="icon-button" onClick={()=>this.setState({showCourseForm:false})}><Icon name="close"/></button></div><div className="form-grid two"><Field label="نام درس"><input name="name" required maxLength={120} placeholder="مثلاً ساختمان داده"/></Field><Field label="کد درس"><input name="course_code" required maxLength={30} placeholder="مثلاً CE-204" dir="ltr"/></Field></div><div className="form-actions"><Button type="submit" disabled={this.state.busy}>{this.state.busy?<span className="spinner"/>:null}ذخیره درس</Button><Button kind="ghost" onClick={()=>this.setState({showCourseForm:false})}>انصراف</Button></div></form>}{this.state.courses.length===0&&!this.state.showCourseForm?<EmptyState icon="book" title="درس ثبت نشده" description="اولین درس را بساز و بعد دفتر دانشجویان و کانال گزارش را متصل کن." action={<Button onClick={()=>this.setState({showCourseForm:true})}><Icon name="plus"/> ایجاد اولین درس</Button>}/>:<div className="course-grid">{this.state.courses.map((c,i)=><article className="course-card" key={c.id}><div className={'course-card-cover cover-'+(i%4)}><span className="course-card-code">{c.course_code}</span><div className="cover-watermark"><Icon name="book" size={55}/></div><span className="course-cover-emoji">{['✦','◈','⌘','✧'][i%4]}</span></div><div className="course-card-body"><div className="course-card-title"><span className="course-avatar indigo">{c.name.slice(0,1)}</span><div><h3>{c.name}</h3><small>کد درس <b dir="ltr">{c.course_code}</b></small></div></div><div className="course-card-meta"><span><Icon name="calendar" size={15}/>{formatNumber(this.state.sessions.filter(s=>s.course_name===c.name).length)} جلسه</span><span><Icon name="users" size={15}/>درس اختصاصی</span></div><div className="course-card-actions"><Button kind="secondary" size="small" onClick={()=>this.loadCourseTools(c.id)}><Icon name="settings"/> تنظیمات درس</Button><Button size="small" kind="ghost" onClick={()=>{this.setPage('جلسه‌ها');this.setState({selectedCourseId:c.id,showSessionForm:true});}}><Icon name="plus"/> جلسه جدید</Button></div></div></article>)}</div>}{this.state.courseSettingsOpen&&this.renderCourseTools()}</div>;
  }
  private renderCourseTools() {
    const course=this.state.courses.find(c=>c.id===this.state.selectedCourseId);
    return <section className="panel course-tools" id="course-tools"><div className="panel-heading"><div><span className="eyebrow">تنظیمات درس</span><h3>{course?.name||'درس منتخب'}</h3></div><button className="icon-button" onClick={()=>this.setState({courseSettingsOpen:false,selectedCourseId:null})}><Icon name="close"/></button></div><div className="settings-tabs"><button className="active"><Icon name="users"/> دفتر دانشجویان</button><button onClick={()=>document.getElementById('channel-settings')?.scrollIntoView({behavior:'smooth'})}><Icon name="send"/> کانال</button><button onClick={()=>document.getElementById('feature-settings')?.scrollIntoView({behavior:'smooth'})}><Icon name="spark"/> قابلیت‌ها</button></div><section className="tool-section"><SectionTitle title="دفتر دانشجویان" subtitle="افراد این فهرست در پایان جلسه، در صورت نداشتن رکورد حضور، غایب شمرده می‌شوند." action={<Button size="small" kind="secondary" onClick={()=>this.setState({showRosterAdd:!this.state.showRosterAdd})}><Icon name="plus"/> افزودن دانشجو</Button>}/>{this.state.showRosterAdd&&<form className="mini-form" onSubmit={(e:any)=>this.addRoster(e)}><Field label="شماره دانشجویی"><input name="student_number" required minLength={3} maxLength={20} inputMode="numeric"/></Field><Field label="نام"><input name="first_name" required/></Field><Field label="نام خانوادگی"><input name="last_name" required/></Field><Field label="شناسه تلگرام (اختیاری)"><input name="telegram_id" inputMode="numeric" dir="ltr"/></Field><Button type="submit" size="small" disabled={this.state.busy}>ثبت در دفتر</Button></form>}{this.state.roster.length===0?<EmptyState icon="users" title="دفتر درس خالی است" description="دانشجو را با شماره دانشجویی به این درس اضافه کن."/>:<div className="table-wrap"><table className="data-table"><thead><tr><th>دانشجو</th><th>شماره دانشجویی</th><th>شناسه تلگرام</th></tr></thead><tbody>{this.state.roster.map((r:any)=><tr key={r.id||r.student_number}><td><div className="person-cell"><span className="person-avatar">{initials(`${r.first_name} ${r.last_name}`)}</span><b>{r.first_name} {r.last_name}</b></div></td><td dir="ltr">{r.student_number}</td><td dir="ltr">{r.telegram_id||'—'}</td></tr>)}</tbody></table></div>}</section><section className="tool-section" id="channel-settings"><SectionTitle title="کانال اختصاصی درس" subtitle="ربات باید مدیر کانال و مجاز به ارسال پیام و عکس باشد."/><form className="mini-form" onSubmit={(e:any)=>this.saveChannel(e)}><Field label="شناسه کانال"><input dir="ltr" placeholder="@my_channel یا -1001234567890" value={this.state.channelChat} onChange={(e:any)=>this.setState({channelChat:e.target.value})}/></Field><Field label="عنوان دلخواه (اختیاری)"><input value={this.state.channelTitle} onChange={(e:any)=>this.setState({channelTitle:e.target.value})} placeholder="گزارش درس"/></Field><Button size="small" type="submit" disabled={this.state.busy}>ذخیره کانال</Button></form><form className="mini-form message-compose" onSubmit={async(e:any)=>{e.preventDefault();if(!this.state.selectedCourseId)return;try{await api(`/teacher/courses/${this.state.selectedCourseId}/channel/message`,{method:'POST',body:{body:this.state.courseMessage}});this.setState({courseMessage:''});this.flash('پیام به کانال ارسال شد.')}catch(err){this.setError(err)}}}><Field label="ارسال پیام آزمایشی به کانال"><textarea rows={2} value={this.state.courseMessage} onChange={(e:any)=>this.setState({courseMessage:e.target.value})} required minLength={1} maxLength={3500} placeholder="متن اطلاعیه…"/></Field><Button kind="secondary" size="small" type="submit" disabled={!this.state.channelChat}><Icon name="send"/> ارسال پیام</Button></form></section><section className="tool-section" id="feature-settings"><SectionTitle title="قابلیت‌های درس" subtitle="این تنظیمات برای همهٔ جلسه‌های جدید همین درس اعمال می‌شود."/><div className="feature-setting-card"><div className="feature-setting-icon"><Icon name="refresh" size={23}/></div><div className="feature-setting-main"><b>کد جلسهٔ چرخشی</b><p>کد روی صفحهٔ پروژکتور هر بازه خودکار عوض می‌شود؛ کد جاری و بازه قبلی پذیرفته می‌شوند.</p><small>در حالت خاموش، کد ثابت جلسه کار می‌کند.</small></div><label className="switch"><input type="checkbox" checked={this.state.rotatingEnabled} onChange={(e:any)=>this.setState({rotatingEnabled:e.target.checked})}/><span/></label></div><div className="interval-setting"><Field label="فاصلهٔ تغییر کد (ثانیه)"><select value={this.state.rotatingInterval} onChange={(e:any)=>this.setState({rotatingInterval:Number(e.target.value)})}><option value="30">۳۰ ثانیه</option><option value="45">۴۵ ثانیه</option><option value="60">۶۰ ثانیه</option></select></Field><Button kind="secondary" size="small" onClick={()=>this.saveCourseFeatures()} disabled={this.state.busy}>ذخیره قابلیت‌ها</Button></div></section></section>;
  }
  private renderSessions() {
    return <div className="jsx-fragment"><SectionTitle title="جلسه‌های حضور و غیاب" subtitle="جلسه بساز، کد را نمایش بده و وضعیت دانشجویان را زنده بررسی کن." action={<Button onClick={()=>this.setState({showSessionForm:!this.state.showSessionForm})}><Icon name="plus"/> ساخت جلسه</Button>}/>{this.state.showSessionForm&&<form className="panel form-panel" onSubmit={(e:any)=>this.createSession(e)}><div className="panel-heading"><div><h3>راه‌اندازی جلسه</h3><p>کد جلسه پس از ساخت تولید می‌شود.</p></div><button type="button" className="icon-button" onClick={()=>this.setState({showSessionForm:false})}><Icon name="close"/></button></div><div className="form-grid two"><Field label="درس"><select name="course_id" required defaultValue={this.state.selectedCourseId||''}><option value="" disabled>انتخاب درس</option>{this.state.courses.map(c=><option key={c.id} value={c.id}>{c.name} · {c.course_code}</option>)}</select></Field><Field label="مدت جلسه (دقیقه)"><input name="duration_minutes" type="number" min={1} max={360} defaultValue={60} required/></Field></div><div className="settings-inline-check"><label><input type="checkbox" name="gps_required"/> GPS برای این جلسه اجباری باشد</label><label><input type="checkbox" name="gps_skip_allowed"/> اجازهٔ رد GPS هنگام اختلال</label></div><div className="form-grid three"><Field label="عرض جغرافیایی"><input name="latitude" type="number" step="any" placeholder="35.7000"/></Field><Field label="طول جغرافیایی"><input name="longitude" type="number" step="any" placeholder="51.4000"/></Field><Field label="شعاع مجاز (متر)"><input name="radius" type="number" min={10} max={2000} defaultValue={100}/></Field></div><div className="form-note"><Icon name="info" size={17}/><span>GPS به‌صورت پیش‌فرض خاموش است. کد چرخشی را از تنظیمات همان درس فعال کن.</span></div><div className="form-actions"><Button type="submit" disabled={this.state.busy}>{this.state.busy?<span className="spinner"/>:null}ایجاد جلسه</Button><Button kind="ghost" onClick={()=>this.setState({showSessionForm:false})}>انصراف</Button></div></form>}{this.state.sessions.length===0?<EmptyState icon="calendar" title="جلسه‌ای برای نمایش نیست" description="برای شروع ثبت حضور، یک جلسه بساز." action={<Button onClick={()=>this.setState({showSessionForm:true})}><Icon name="plus"/> ساخت جلسه</Button>}/>:<div className="panel sessions-panel"><div className="table-wrap"><table className="data-table"><thead><tr><th>درس</th><th>کد ثابت</th><th>شروع</th><th>وضعیت</th><th>حاضران</th><th></th></tr></thead><tbody>{this.state.sessions.map(s=><tr key={s.id}><td><div className="person-cell"><span className="course-avatar indigo"><Icon name="calendar" size={17}/></span><div><b>{s.course_name}</b><small>جلسه #{formatNumber(s.id)}</small></div></div></td><td><code>{s.session_code}</code></td><td>{s.start}</td><td><Badge value={s.active?'approved':'not_marked'}/></td><td><b>{formatNumber(s.present_count)}</b></td><td><Button size="small" kind="secondary" onClick={()=>this.openSession(s.id)}><Icon name="eye" size={16}/> مدیریت</Button></td></tr>)}</tbody></table></div></div>}{this.state.selectedSessionId!==null&&this.renderSessionDetail()}</div>;
  }
  private renderSessionDetail() {
    const detail=this.state.detail; const session=detail?.session; const display=this.state.displayCode; const id=this.state.selectedSessionId;
    if (id===null) return null;
    return <div className="detail-overlay"><section className="detail-sheet"><header className="detail-header"><div><span className="eyebrow">جزئیات جلسه</span><h2>{session?.course_name||'در حال بارگذاری جلسه…'}</h2><p>{session?.start||''} · شناسه جلسه {formatNumber(id)}</p></div><button className="icon-button" onClick={()=>this.closeSessionDetail()}><Icon name="close"/></button></header>{!detail?<div className="detail-loading"><span className="spinner large"/>در حال دریافت اطلاعات جلسه…</div>:<div className="jsx-fragment"><div className="projector-panel"><div className="projector-left"><span className="projector-live"><i/> {session.active?'جلسه در حال برگزاری':'جلسه بسته شده'}</span><h3>{display?.rotation_enabled?'کد چرخشی پروژکتور':'کد جلسه'}</h3><p>{display?.rotation_enabled?`کد هر ${formatNumber(display.interval_seconds)} ثانیه تغییر می‌کند.`:'این کد برای اشتراک‌گذاری جلسه استفاده می‌شود.'}</p><div className="projector-code" dir="ltr">{display?.current_code||session.session_code||'————'}</div>{display?.rotation_enabled&&<small>کد قبلی تا پایان بازه پذیرفته می‌شود: <b dir="ltr">{display.previous_code}</b> · تغییر بعدی {formatNumber(display.seconds_until_rotation)} ثانیه دیگر</small>}</div><div className="projector-actions"><Button kind="secondary" onClick={()=>{navigator.clipboard?.writeText(String(display?.current_code||session.session_code||''));this.flash('کد جاری کپی شد.')}}><Icon name="file"/> کپی کد</Button><Button kind="secondary" onClick={()=>downloadFile(`/teacher/sessions/${id}/export.xlsx`,`hazereno-session-${id}.xlsx`).catch(e=>this.setError(e))}><Icon name="download"/> دریافت Excel</Button><Button kind="ghost" onClick={()=>downloadFile(`/teacher/sessions/${id}/export.csv`,`hazereno-session-${id}.csv`).catch(e=>this.setError(e))}>دریافت CSV</Button></div></div><div className="detail-stat-grid"><StatCard title="حاضر و تأخیر" value={formatNumber(detail.count)} icon="users" tone="green"/><StatCard title="کل رکوردها" value={formatNumber(detail.total_records)} icon="file" tone="blue"/><StatCard title="تلاش‌های ناموفق" value={formatNumber(detail.attempts?.length||0)} icon="alert" tone="amber"/></div><div className="detail-section"><SectionTitle title="فهرست حضور" subtitle="وضعیت ثبت‌شده و روش ثبت برای هر دانشجو."/><div className="table-wrap"><table className="data-table"><thead><tr><th>دانشجو</th><th>وضعیت</th><th>روش</th><th>زمان</th><th>فاصله</th><th>شباهت چهره</th><th>شواهد</th></tr></thead><tbody>{detail.present?.map((r:AttendanceRecord,i:number)=><tr key={`${r.student_number}-${i}`}><td><div className="person-cell"><span className="person-avatar">{initials(r.name)}</span><div><b>{r.name}</b><small dir="ltr">{r.student_number}</small></div></div></td><td><Badge value={r.status}/></td><td><span className="table-secondary">{r.method==='manual'?'ثبت دستی':r.method==='face_gps_skipped'?'چهره · رد GPS':r.method==='face'?'چهره و آزمون زنده':r.method||'دفتر درس'}</span></td><td>{r.time||'—'}</td><td>{r.distance==null?'—':`${formatNumber(r.distance)} متر`}</td><td>{r.similarity==null?'—':r.similarity.toFixed(3)}</td><td>{r.has_photo?<Button size="small" kind="ghost" onClick={()=>this.showProtectedImage(`/teacher/sessions/${id}/photo/${r.student_id}`)}><Icon name="camera" size={15}/> عکس</Button>:'—'}</td></tr>)}</tbody></table>{detail.present?.length===0&&<EmptyState title="رکوردی ثبت نشده" description="هنوز دانشجویی حضور خود را ثبت نکرده است."/>}</div></div><div className="detail-two-col"><section className="detail-section"><SectionTitle title="ثبت دستی حضور" subtitle="برای حاضر، غایب یا تأخیر؛ دلیل تغییر ثبت می‌شود."/><form className="mini-form" onSubmit={(e:any)=>this.manualAttendance(e)}><Field label="شماره دانشجویی"><input name="student_number" inputMode="numeric" required placeholder="شماره دانشجویی"/></Field><Field label="وضعیت"><select name="status"><option value="present">حاضر</option><option value="late">تأخیر</option><option value="absent">غایب</option></select></Field><Field label="دلیل ثبت/اصلاح"><textarea name="reason" required minLength={3} maxLength={500} rows={2} placeholder="دلیل تغییر وضعیت…"/></Field><Button type="submit" size="small" disabled={this.state.busy}><Icon name="check"/> ثبت تغییر</Button></form></section><section className="detail-section"><SectionTitle title="تنظیمات جلسه" subtitle="این تنظیمات مربوط به همین جلسه است."/><form className="settings-form" onSubmit={(e:any)=>this.saveSessionSettings(e)}><label><input type="checkbox" name="gps_required" defaultChecked={!!this.state.detailSettings?.gps_required}/> GPS اجباری</label><label><input type="checkbox" name="gps_skip_allowed" defaultChecked={!!this.state.detailSettings?.gps_skip_allowed}/> اجازه رد GPS در اختلال</label><div className="form-grid two"><Field label="عرض جغرافیایی"><input name="latitude" type="number" step="any" defaultValue={this.state.detailSettings?.latitude||''}/></Field><Field label="طول جغرافیایی"><input name="longitude" type="number" step="any" defaultValue={this.state.detailSettings?.longitude||''}/></Field></div><Field label="شعاع GPS (متر)"><input name="radius" type="number" min={10} max={2000} defaultValue={this.state.detailSettings?.radius||100}/></Field><label><input type="checkbox" name="voice_message_enabled" defaultChecked={!!this.state.detailSettings?.voice_message_enabled}/> دریافت ویس توضیحی</label><label><input type="checkbox" name="summary_enabled" defaultChecked={!!this.state.detailSettings?.summary_enabled}/> خلاصه‌نویسی دانشجو</label><label><input type="checkbox" name="publish_audio" defaultChecked={!!this.state.detailSettings?.publish_audio}/> انتشار ویس در کانال</label><Field label="نحوه گزارش کانال"><select name="publish_mode" defaultValue={this.state.detailSettings?.publish_mode||'each'}><option value="each">هر حضور</option><option value="final">پایان جلسه</option><option value="both">هر حضور و پایان جلسه</option><option value="off">فقط شواهد تصویری</option></select></Field><Field label="نگهداری رسانه (روز)"><input name="retention_days" type="number" min={1} max={3650} defaultValue={this.state.detailSettings?.retention_days||30}/></Field><Button type="submit" size="small" disabled={this.state.busy}>ذخیره تنظیمات</Button></form></section></div><section className="detail-section"><SectionTitle title="درخواست‌های غیبت موجه" subtitle="دلیل ارسالی را بخوان و نتیجه را ثبت کن."/><div className="excuse-list">{this.state.excuses.length===0?<p className="muted-text">درخواستی برای این جلسه ثبت نشده است.</p>:this.state.excuses.map(ex=><article className="excuse-card" key={ex.id}><div className="excuse-avatar"><Icon name="message"/></div><div className="excuse-main"><div className="excuse-top"><div><b>{ex.first_name} {ex.last_name}</b><small>{ex.student_number} · {ex.created}</small></div><Badge value={ex.status}/></div><p>{ex.reason}</p>{ex.review_note&&<small>یادداشت استاد: {ex.review_note}</small>}{ex.status==='pending'&&<div className="inline-actions"><Button size="small" onClick={()=>this.reviewExcuse(ex.id,'approved')}>تأیید غیبت موجه</Button><Button size="small" kind="danger" onClick={()=>this.reviewExcuse(ex.id,'rejected')}>رد درخواست</Button></div>}</div></article>)}</div></section><div className="detail-two-col"><section className="detail-section"><SectionTitle title="خلاصه‌های دانشجویان" subtitle="خلاصه درس را بررسی کن."/><div className="review-list">{this.state.summaries.length===0?<p className="muted-text">خلاصه‌ای ثبت نشده یا این قابلیت فعال نیست.</p>:this.state.summaries.map(s=><article className="review-card" key={s.id}><div><b>{s.first_name} {s.last_name}</b><small>{s.student_number} · {s.created}</small></div><Badge value={s.status}/><p>{s.body}</p>{s.status==='pending'&&<div className="inline-actions"><Button size="small" onClick={()=>this.reviewSummary(s.id,'reviewed')}>بررسی شد</Button><Button size="small" kind="secondary" onClick={()=>this.reviewSummary(s.id,'needs_revision')}>نیازمند بازبینی</Button></div>}</article>)}</div></section><section className="detail-section"><SectionTitle title="ویس‌های توضیحی" subtitle="فقط محتوای ویس را بررسی کن؛ شباهت صدا محاسبه نمی‌شود."/><div className="review-list">{this.state.voices.length===0?<p className="muted-text">ویسی ثبت نشده است.</p>:this.state.voices.map(v=><VoiceReviewItem key={v.id} item={v} sessionId={id!} onReview={(status:'reviewed'|'rejected')=>this.reviewVoice(v.id,status)}/>)}</div></section></div><section className="detail-section"><SectionTitle title="عکس تخته" subtitle="تصویر تخته در شواهد جلسه نگه‌داری می‌شود."/><div className="inline-actions"><label className="upload-button standalone"><Icon name="upload"/> انتخاب تصویر تخته<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e:any)=>this.uploadBoardPhoto(e)}/></label><Button kind="secondary" size="small" onClick={()=>this.showProtectedImage(`/teacher/sessions/${id}/board-photo`)}><Icon name="eye"/> مشاهده عکس تخته</Button><Button kind="secondary" size="small" onClick={()=>this.showProtectedImage(`/teacher/sessions/${id}/class-photo`)}><Icon name="eye"/> مشاهده عکس مرجع کلاس</Button></div></section>{session.active&&<div className="detail-footer"><span><Icon name="alert" size={17}/> بستن جلسه غیبت دانشجوهای بدون رکورد را ثبت می‌کند.</span><Button kind="danger" onClick={()=>this.endSession()} disabled={this.state.busy}>پایان جلسه</Button></div>}</div>}</section></div>;
  }
  private async showProtectedImage(path:string) {
    const token=authToken(); const headers:Record<string,string>={}; if(token) headers.Authorization=`Bearer ${token}`;
    try { const response=await fetch(`/api${path}`,{headers}); if(!response.ok) throw new Error('تصویر پیدا نشد یا دسترسی ندارید.'); const url=URL.createObjectURL(await response.blob()); const win=window.open(); if(win){win.document.write(`<html lang="fa" dir="rtl"><title>شواهد جلسه</title><body style="margin:0;background:#111;display:grid;place-items:center;min-height:100vh"><img src="${url}" style="max-width:100%;max-height:100vh;object-fit:contain" /></body></html>`);} else this.flash('مرورگر بازکردن تصویر را مسدود کرد.'); }
    catch(e){this.setError(e);}
  }
  private renderTeacherMessaging() {
    return <div className="jsx-fragment"><SectionTitle title="پیام‌رسانی به کلاس" subtitle="اطلاعیه را به اعضای ثبت‌شدهٔ یک درس بفرست."/><div className="panel message-send-panel"><form className="form-stack" onSubmit={async(e:any)=>{e.preventDefault();const data=new FormData(e.currentTarget);try{const r=await api<any>(`/teacher/courses/${data.get('course_id')}/message`,{method:'POST',body:{body:String(data.get('body')||'').trim()}});this.flash(`پیام ارسال شد: ${formatNumber(r.sent)} از ${formatNumber(r.total)} دانشجو.`);e.currentTarget.reset();}catch(err){this.setError(err);}}}><Field label="درس"><select name="course_id" required defaultValue=""><option value="" disabled>انتخاب درس</option>{this.state.courses.map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select></Field><Field label="متن پیام"><textarea name="body" rows={5} required minLength={1} maxLength={3500} placeholder="اطلاعیه کلاس، تغییر زمان یا توضیحات لازم…"/></Field><div className="form-note"><Icon name="info"/><span>ارسال به دانشجوهایی انجام می‌شود که در دفتر درس هستند یا سابقه حضور در درس دارند و شناسه تلگرام دارند.</span></div><Button type="submit" disabled={this.state.busy}><Icon name="send"/> ارسال پیام به دانشجویان</Button></form></div></div>;
  }
  private renderAdmin() {
    if (this.state.page === 'استادان') return <div className="jsx-fragment"><SectionTitle title="مدیریت استادان" subtitle="ایجاد و فعال یا غیرفعال‌سازی حساب‌های استاد." action={<Button onClick={()=>this.setState({showTeacherForm:!this.state.showTeacherForm})}><Icon name="plus"/> ساخت حساب استاد</Button>}/>{this.state.showTeacherForm&&<form className="panel form-panel" onSubmit={(e:any)=>this.createAdminTeacher(e)}><div className="form-grid two"><Field label="نام کاربری"><input name="username" required minLength={1} maxLength={64} dir="ltr" pattern="[A-Za-z0-9_.-]+" placeholder="dr_ahmadi"/></Field><Field label="رمز عبور اولیه"><input name="password" type="password" required minLength={8} maxLength={200} dir="ltr" placeholder="حداقل ۸ نویسه"/></Field></div><div className="form-actions"><Button type="submit" disabled={this.state.busy}>ساخت حساب</Button><Button kind="ghost" onClick={()=>this.setState({showTeacherForm:false})}>انصراف</Button></div></form>}<div className="panel"><div className="table-wrap"><table className="data-table"><thead><tr><th>نام کاربری</th><th>درس‌ها</th><th>وضعیت</th><th>عملیات</th></tr></thead><tbody>{this.state.adminTeachers.map((t:any)=><tr key={t.id}><td><div className="person-cell"><span className="person-avatar">{initials(t.username)}</span><b>{t.username}</b></div></td><td>{formatNumber(t.course_count||0)}</td><td><Badge value={t.is_active?'approved':'absent'}/></td><td><div className="inline-actions"><Button size="small" kind="secondary" onClick={()=>this.mutateAdminTeacher(t.id,'active',!t.is_active)}>{t.is_active?'غیرفعال‌سازی':'فعال‌سازی'}</Button>{!t.is_admin&&<Button size="small" kind="danger" onClick={()=>this.mutateAdminTeacher(t.id,'delete')}><Icon name="trash" size={15}/> حذف</Button>}</div></td></tr>)}</tbody></table></div></div></div>;
    if (this.state.page === 'دانشجویان') return <div className="jsx-fragment"><SectionTitle title="مدیریت دانشجویان" subtitle="جست‌وجو، مسدودسازی یا حذف حساب دانشجو."/><form className="search-bar panel" onSubmit={(e:any)=>this.searchAdminStudents(e)}><div className="input-icon"><Icon name="search"/><input value={this.state.adminQuery} onChange={(e:any)=>this.setState({adminQuery:e.target.value})} placeholder="جست‌وجو با نام، شماره دانشجویی یا شناسه تلگرام…"/></div><Button type="submit"><Icon name="search"/> جست‌وجو</Button></form><div className="panel"><div className="table-wrap"><table className="data-table"><thead><tr><th>دانشجو</th><th>شماره دانشجویی</th><th>شناسه تلگرام</th><th>وضعیت</th><th>عملیات</th></tr></thead><tbody>{this.state.adminStudents.map((s:any)=><tr key={s.id}><td><div className="person-cell"><span className="person-avatar">{initials(`${s.first_name} ${s.last_name}`)}</span><b>{s.first_name} {s.last_name}</b></div></td><td dir="ltr">{s.student_number}</td><td dir="ltr">{s.telegram_id}</td><td><Badge value={s.is_banned?'absent':'approved'}/></td><td><div className="inline-actions"><Button size="small" kind="secondary" onClick={()=>this.mutateAdminStudent(s.id,'ban',s.is_banned)}>{s.is_banned?'رفع مسدودی':'مسدودسازی'}</Button><Button size="small" kind="danger" onClick={()=>this.mutateAdminStudent(s.id,'delete')}><Icon name="trash" size={15}/></Button></div></td></tr>)}</tbody></table>{!this.state.adminStudents.length&&<EmptyState title="دانشجویی پیدا نشد" description="نام یا شماره دانشجویی را جست‌وجو کن."/>}</div></div></div>;
    const overview=this.state.adminOverview||{};
    return <div className="jsx-fragment"><div className="welcome-banner admin-welcome"><div className="welcome-content"><span className="eyebrow">مدیریت مرکزی</span><h1>پنل مدیریت <span>حاضرینو</span></h1><p>وضعیت حساب‌ها و ساختار آموزشی سامانه را یک‌جا مدیریت کن.</p><div className="welcome-actions"><Button onClick={()=>this.setPage('استادان')}><Icon name="graduation"/> مدیریت استادان</Button><button className="subtle-action" onClick={()=>this.setPage('دانشجویان')}>فهرست دانشجویان <Icon name="arrow" size={16}/></button></div></div><div className="welcome-art admin-art"><div className="admin-shield"><Icon name="shield" size={48}/><Icon name="check" size={20}/></div><span className="art-float admin-float-one"><Icon name="users"/></span><span className="art-float admin-float-two"><Icon name="chart"/></span></div></div><div className="stat-grid four"><StatCard title="استادان فعال" value={formatNumber(overview.teachers||0)} note="حساب‌های آموزشی" icon="graduation" tone="blue"/><StatCard title="دانشجویان" value={formatNumber(overview.students||0)} note="حساب‌های ثبت‌شده" icon="users" tone="green"/><StatCard title="درس‌ها" value={formatNumber(overview.courses||0)} note="کل درس‌های سامانه" icon="book" tone="violet"/><StatCard title="جلسه‌ها" value={formatNumber(overview.sessions||0)} note="کل جلسه‌های ساخته‌شده" icon="calendar" tone="amber"/></div><div className="dashboard-grid"><section className="panel"><SectionTitle title="دسترسی سریع" subtitle="مدیریت حساب‌های سامانه"/><button className="quick-action" onClick={()=>this.setPage('استادان')}><span className="quick-icon blue"><Icon name="graduation"/></span><span><b>مدیریت استادان</b><small>ساخت و فعال‌سازی حساب‌ها</small></span><Icon name="chevron"/></button><button className="quick-action" onClick={()=>this.setPage('دانشجویان')}><span className="quick-icon green"><Icon name="users"/></span><span><b>مدیریت دانشجویان</b><small>جست‌وجو و کنترل دسترسی</small></span><Icon name="chevron"/></button></section><section className="panel"><SectionTitle title="وضعیت سامانه" subtitle="خلاصهٔ اطلاعات اصلی"/><div className="system-status"><span className="system-status-icon"><Icon name="checkCircle"/></span><div><b>{this.state.activeFaceModel?.label || "مدل چهره نامشخص"}</b><p>{this.state.activeFaceModel ? `بردار ${formatNumber(this.state.activeFaceModel.dimensions)} بعدی · ${this.state.activeFaceModel.installed ? "فایل مدل نصب شده است" : "فایل مدل روی سرور موجود نیست"}` : "دریافت وضعیت مدل ناموفق بود."}</p></div><Badge value={this.state.activeFaceModel?.installed ? "approved" : "needs_revision"}/></div></section></div></div>;
  }
  render() {
    if (this.state.booting) return <div className="boot-screen"><BrandMark/><span className="spinner large"/><b>حاضرینو در حال آماده‌شدن است…</b><small>در حال بررسی حساب و اتصال امن</small></div>;
    if (this.state.role === 'guest') return this.renderGuest();
    if (this.state.role === 'student' && (!this.state.student || this.state.page==='تکمیل چهره')) return this.renderRegistration();
    const content = this.state.role === 'student' ? this.renderStudent() : this.state.role === 'teacher' ? this.renderTeacher() : this.renderAdmin();
    return <div className="jsx-fragment">{this.renderShell(content)}{this.state.role==='student'&&this.state.selectedSessionId===-1&&<AttendanceWizard faceReference={this.state.faceReference} onClose={()=>this.setState({selectedSessionId:null})} onSuccess={async(result:any)=>{this.setState({selectedSessionId:null});await this.loadStudentData();this.flash(`حضور در ${result.class_name||'جلسه'} با موفقیت ثبت شد.`);}} />}{this.state.role==='teacher'&&this.state.selectedSessionId!==null&&null}</div>;
  }
}

function StudentClassCard(props: { item: StudentClass; onJoin:()=>void }) {
  const c=props.item; return <article className="class-card"><div className={'class-card-cover class-cover-'+(c.course_id%4)}><span className="course-card-code">{c.course_code}</span><span className="class-art-symbol"><Icon name="book" size={42}/></span></div><div className="class-card-main"><div className="class-card-head"><div><h3>{c.course_name}</h3><small>کد درس <b dir="ltr">{c.course_code}</b></small></div><Badge value={c.status}/></div><div className="class-card-details"><span><Icon name="calendar" size={15}/>{c.session_id?`جلسه ${formatNumber(c.session_id)}`:'بدون جلسه'}</span><span><Icon name="refresh" size={15}/>{c.rotating_code_enabled?'کد چرخشی':'کد ثابت'}</span></div><div className="class-card-footer">{c.session_active&&c.status==='not_marked'?<Button size="small" onClick={props.onJoin}>ثبت حضور <Icon name="arrow" size={15}/></Button>:<span className="muted-text">{c.status==='absent'?'غیبت ثبت شده':statusLabels[c.status]||c.status}</span>}</div></div></article>;
}
function StudentClassRow(props: { item: StudentClass; onJoin:()=>void }) {
  const c=props.item;return <div className="session-row"><div className="course-avatar indigo"><Icon name="book" size={19}/></div><div className="session-row-main"><b>{c.course_name}</b><small>{c.rotating_code_enabled?'کد چرخشی · کد را از استاد بگیر':`کد درس ${c.course_code}`}</small></div><div className="session-row-side"><Badge value={c.status}/></div>{c.session_active&&c.status==='not_marked'&&<Button size="small" kind="secondary" onClick={props.onJoin}>ورود <Icon name="chevron"/></Button>}</div>;
}
interface VoiceReviewProps { item: VoiceRecord; sessionId:number; onReview:(status:'reviewed'|'rejected')=>void; }
class VoiceReviewItem extends React.Component<VoiceReviewProps, { url: string; loading: boolean }> {
  constructor(props:VoiceReviewProps){super(props);this.state={url:'',loading:false};}
  componentWillUnmount(){if(this.state.url)URL.revokeObjectURL(this.state.url);}
  private async load(){this.setState({loading:true});try{const headers:Record<string,string>={Authorization:`Bearer ${authToken()}`};const r=await fetch(`/api/teacher/voice/${this.props.item.id}/audio`,{headers});if(!r.ok)throw new Error('دریافت ویس ناموفق بود.');this.setState({url:URL.createObjectURL(await r.blob())});}catch(e){window.alert((e as any).message)}finally{this.setState({loading:false});}}
  render(){const item=this.props.item;return <article className="review-card"><div><b>{item.first_name} {item.last_name}</b><small>{item.student_number}</small></div><Badge value={item.status}/>{this.state.url?<audio controls src={this.state.url} className="voice-player"/>:<Button size="small" kind="secondary" onClick={()=>this.load()} disabled={this.state.loading}>{this.state.loading?<span className="spinner"/>:<Icon name="play"/>} پخش ویس</Button>}{item.status==='pending'&&<div className="inline-actions"><Button size="small" onClick={()=>this.props.onReview('reviewed')}>بررسی شد</Button><Button size="small" kind="danger" onClick={()=>this.props.onReview('rejected')}>رد ویس</Button></div>}</article>;}
}

interface WizardProps { faceReference: FaceReference | null; onClose:()=>void; onSuccess:(result:any)=>void; }
interface WizardState { step: string; code: string; session: any; location: any; gpsSkip: boolean; photo: string; challenge: any; message: string; error: string; busy: boolean; fingerCount: number | null; statusText: string; result: any; voiceRecording: boolean; voiceBusy: boolean; voiceSent: boolean; summaryText: string; summarySent: boolean; }
class AttendanceWizard extends React.Component<WizardProps, WizardState> {
  private rearVideo: HTMLVideoElement | null = null; private frontVideo: HTMLVideoElement | null = null; private rearStream: MediaStream | null = null; private frontStream: MediaStream | null = null;
  private cameraRequest = 0;
  private liveCanvas: HTMLCanvasElement | null = null;
  private hands: any = null; private audioRecorder: MediaRecorder | null = null; private audioStream: MediaStream | null = null; private audioChunks: BlobPart[] = []; private latestCount: number | null = null; private stopped = false; private liveStage = 'fingers'; private fingerStreak = 0; private yawStreak = 0; private baselineYaw: number[] = []; private frontFrame: HTMLCanvasElement | null = null; private liveStartedAt = 0; private lastUiUpdate = 0;
  constructor(props: WizardProps) { super(props); this.state={step:'code',code:'',session:null,location:null,gpsSkip:false,photo:'',challenge:null,message:'',error:'',busy:false,fingerCount:null,statusText:'',result:null,voiceRecording:false,voiceBusy:false,voiceSent:false,summaryText:'',summarySent:false}; }
  componentWillUnmount(){this.cameraRequest++;this.stopped=true;this.stopCameras();try{this.hands?.close?.()}catch(_){} }
  private stopCameras(){for(const stream of [this.rearStream,this.frontStream])stream?.getTracks().forEach(t=>t.stop());this.rearStream=null;this.frontStream=null;if(this.rearVideo)this.rearVideo.srcObject=null;if(this.frontVideo)this.frontVideo.srcObject=null;}
  private stopRear(){this.rearStream?.getTracks().forEach(t=>t.stop());this.rearStream=null;if(this.rearVideo)this.rearVideo.srcObject=null;}
  private stopFront(){this.liveCanvas=null;this.frontStream?.getTracks().forEach(t=>t.stop());this.frontStream=null;if(this.frontVideo)this.frontVideo.srcObject=null;}
  private async checkCode(){this.setState({busy:true,error:'',message:''});try{const session=await api<any>(`/session/${encodeURIComponent(digitsOnly(this.state.code))}`);if(session.already_attended){this.setState({error:'حضور تو در این جلسه قبلاً ثبت شده است.',busy:false});return}if(this.props.faceReference?.requires_reregistration||!this.props.faceReference?.face_embeddings?.length){this.setState({error:'نمونه‌های چهره در دسترس نیست؛ ابتدا چهره را ثبت یا به‌روزرسانی کن.',busy:false});return}this.setState({session,step:session.gps_required?'gps':'class',busy:false,message:session.gps_required?'این جلسه به بررسی موقعیت مکانی نیاز دارد.':'GPS برای این جلسه فعال نیست؛ می‌توانی عکس محیط کلاس را ثبت کنی.'});}catch(e){this.setState({error:(e as any).message,busy:false});}}
  private async locate(){if(!navigator.geolocation){this.setState({error:'مرورگر موقعیت مکانی را پشتیبانی نمی‌کند.'});return}this.setState({busy:true,error:'',message:'در حال دریافت موقعیت مکانی…'});navigator.geolocation.getCurrentPosition(async(pos)=>{const location={latitude:pos.coords.latitude,longitude:pos.coords.longitude,accuracy:pos.coords.accuracy};try{const r=await api<any>('/location-check',{method:'POST',body:{session_code:this.state.code, ...location}});if(!r.within||!r.accuracy_ok){this.setState({location,error:!r.accuracy_ok?`دقت GPS کافی نیست (${formatNumber(Math.round(location.accuracy))} متر).`: 'به نظر می‌رسد بیرون از محدوده مجاز کلاس هستی.',busy:false,message:''});return}this.setState({location,step:'class',busy:false,message:'موقعیت مکانی با موفقیت بررسی شد.'});}catch(e){this.setState({error:(e as any).message,busy:false});}},(e)=>this.setState({error:e.code===1?'دسترسی موقعیت مکانی رد شد. از تنظیمات گوشی اجازه بده یا با اجازه استاد این مرحله را رد کن.':'دریافت GPS ناموفق بود؛ نزدیک پنجره برو و دوباره امتحان کن.',busy:false}),{enableHighAccuracy:true,timeout:15000,maximumAge:0});}
  private async skipGps(){if(!this.state.session?.gps_skip_allowed)return;this.setState({gpsSkip:true,step:'class',busy:false,error:'',message:'مرحله GPS با اجازه استاد رد می‌شود و این موضوع در سابقه ثبت خواهد شد.'});}
  private async startRearCamera(){
    if(this.state.busy)return;
    const request=++this.cameraRequest;
    this.stopRear();
    this.setState({busy:true,error:'',message:'در حال بازکردن دوربین…'});
    let stream:MediaStream|null=null;
    try{
      stream=await acquireCamera('environment');
      if(request!==this.cameraRequest){releaseCamera(stream);return;}
      this.rearStream=stream;
      // Reveal the video before waiting for frames. Some Android WebViews suspend hidden video.
      await new Promise<void>(resolve=>this.setState({message:'در حال نمایش تصویر دوربین…'},resolve));
      if(!this.rearVideo)throw new Error('نمای دوربین آماده نیست.');
      await showCamera(this.rearVideo,stream);
      if(request!==this.cameraRequest){releaseCamera(stream);return;}
      this.setState({busy:false,message:'دوربین پشت روشن است؛ محیط کلاس یا تخته را در کادر بگیر.',error:''});
    }catch(error){
      releaseCamera(stream);this.stopRear();
      if(request===this.cameraRequest)this.setState({busy:false,error:cameraError(error),message:''});
    }
  }
  private async captureClassPhoto(){try{if(!this.rearVideo||!this.rearStream)throw new Error('ابتدا دوربین پشت را فعال کن.');const photo=compressedClassPhoto(this.rearVideo);this.stopRear();this.setState({photo,step:'liveReady',error:'',message:'عکس محیط کلاس آماده شد و دوربین پشت بسته شد.'});}catch(e){this.setState({error:(e as any).message});}}
  private async initHands(){if(this.hands)return this.hands;await loadScriptOnce('/mediapipe/hands/hands.js');if(!window.Hands)throw new Error('MediaPipe Hands نصب نیست؛ اسکریپت deploy/fetch_client_models.sh را اجرا کن.');const hands=new window.Hands({locateFile:(file:string)=>`/mediapipe/hands/${file}`});hands.setOptions({maxNumHands:1,modelComplexity:/Android/i.test(navigator.userAgent)?0:1,minDetectionConfidence:.55,minTrackingConfidence:.5});hands.onResults((results:any)=>{const all=results.multiHandLandmarks||[];this.latestCount=all.length===1?countHandFingers(all[0]):null});if(typeof hands.initialize==='function')await hands.initialize();this.hands=hands;return hands;}
  private async startLiveness(){
    if(this.state.busy)return;
    const request=++this.cameraRequest;
    this.stopped=false;
    this.setState({busy:true,error:'',message:'در حال بازکردن دوربین جلو…'});
    let stream:MediaStream|null=null;
    try{
      stream=await acquireCamera('user');
      if(request!==this.cameraRequest){releaseCamera(stream);return;}
      this.frontStream=stream;
      this.setState({message:'در حال آماده‌سازی مدل‌های پردازش…'});
      const human=await getHuman();
      const hands=await this.initHands();
      if(request!==this.cameraRequest){releaseCamera(stream);return;}
      // Start the server deadline only after camera and models are ready.
      const challenge=await api<any>('/challenge',{method:'POST',body:{session_code:this.state.code}});
      if(request!==this.cameraRequest){releaseCamera(stream);return;}
      this.liveStage='fingers';this.fingerStreak=0;this.yawStreak=0;this.baselineYaw=[];this.frontFrame=null;this.latestCount=null;
      await new Promise<void>(resolve=>this.setState({challenge,step:'live',fingerCount:null,busy:false,statusText:`${formatNumber(challenge.fingers)} انگشت را نشان بده.`,message:`چالش تا ${formatNumber(challenge.ttl)} ثانیه معتبر است.`},resolve));
      if(!this.frontVideo)throw new Error('نمای دوربین آماده نیست.');
      await showCamera(this.frontVideo,stream);
      if(request!==this.cameraRequest){releaseCamera(stream);return;}
      this.liveStartedAt=Date.now();
      this.runLiveLoop(human,hands);
    }catch(error){
      releaseCamera(stream);this.stopFront();
      if(request===this.cameraRequest)this.setState({error:cameraError(error),busy:false,step:'liveReady',message:''});
    }
  }
  private async runLiveLoop(human:any,hands:any){if(this.stopped)return;if(Date.now()-this.liveStartedAt>90000){this.stopFront();this.setState({error:'مهلت آزمون تمام شد؛ دوباره شروع کن.',step:'liveReady'});return}if(!this.frontVideo||this.frontVideo.readyState<2){window.setTimeout(()=>this.runLiveLoop(human,hands),120);return}try{const video=this.frontVideo;
      const scale=Math.min(1,640/Math.max(video.videoWidth,video.videoHeight));
      const width=Math.max(1,Math.round(video.videoWidth*scale)),height=Math.max(1,Math.round(video.videoHeight*scale));
      const frame=this.liveCanvas||(this.liveCanvas=document.createElement('canvas'));
      if(frame.width!==width)frame.width=width;
      if(frame.height!==height)frame.height=height;
      const context=frame.getContext('2d');
      if(!context)throw new Error('پردازش تصویر در دسترس نیست.');
      context.drawImage(video,0,0,width,height);
      const result=await human.detect(frame);await hands.send({image:frame});const yaw=faceYaw(result);const count=this.latestCount;const challenge=this.state.challenge;if(!this.frontFrame&&yaw!==null&&Math.abs(yaw)<=12&&result.face?.length===1)this.frontFrame=cameraCanvas(this.frontVideo,1600);if(this.liveStage==='fingers'){this.fingerStreak=count===challenge.fingers?this.fingerStreak+1:0;if(Date.now()-this.lastUiUpdate>350){this.lastUiUpdate=Date.now();this.setState({fingerCount:count,statusText:`تعداد تشخیص‌داده‌شده: ${count===null?'نامشخص':formatNumber(count)} · پایداری ${formatNumber(this.fingerStreak)}/۸`});}if(this.fingerStreak>=8){this.liveStage='baseline';this.baselineYaw=[];this.setState({statusText:'تعداد انگشت تأیید شد؛ دست را پایین بیاور و سرت را مستقیم نگه دار.'});}}else if(this.liveStage==='baseline'){if(yaw!==null){this.baselineYaw.push(yaw);if(this.baselineYaw.length>10)this.baselineYaw.shift();}if(this.baselineYaw.length>=5){this.liveStage='turn';this.setState({statusText:`حالا سرت را به سمت ${challenge.direction==='left'?'چپ':'راست'} بچرخان و کمی نگه دار.`});}}else if(this.liveStage==='turn'){if(yaw===null||this.baselineYaw.length<5)this.yawStreak=0;else{const sorted=[...this.baselineYaw].sort((a,b)=>a-b);const base=sorted[Math.floor(sorted.length/2)];const delta=yaw-base;const sign=challenge.direction==='left'?-1:1;this.yawStreak=delta*sign>0&&Math.abs(delta)>=10?this.yawStreak+1:0;if(Date.now()-this.lastUiUpdate>350){this.lastUiUpdate=Date.now();this.setState({statusText:`چرخش سر: ${delta.toFixed(0)}° · فریم پایدار ${formatNumber(this.yawStreak)}/۴`});}if(this.yawStreak>=4){this.liveStage='complete';this.stopped=true;this.stopFront();await this.completeAttendance(human);return;}}}}catch(e){console.warn('live frame',e)}window.setTimeout(()=>this.runLiveLoop(human,hands),110);}
  private async completeAttendance(human:any){this.setState({step:'submitting',busy:true,message:'آزمون کامل شد؛ در حال تطبیق چهره و ثبت حضور…',error:''});try{if(!this.frontFrame)throw new Error('فریم مستقیم چهره ثبت نشد؛ آزمون را دوباره انجام بده.');if(!window.FaceEngine)await loadScriptOnce('/face-engine.js');const result=await window.FaceEngine!.extract(this.frontFrame,human);const reference=this.props.faceReference!;if(result.model_name!==reference.face_model)throw new Error('مدل چهره تغییر کرده است؛ چهره را دوباره ثبت کن.');const score=Math.max(...(reference.face_embeddings||[]).map(ref=>cosineSimilarity(ref,result.embedding)));if(score<(reference.threshold||.4))throw new Error(`شباهت چهره کافی نبود (${score.toFixed(3)}). نور را بهتر کن و آزمون را دوباره انجام بده.`);const challenge=this.state.challenge;const body:any={challenge_id:challenge.challenge_id,fingers_count:challenge.fingers,head_direction:challenge.direction,face_embedding:result.embedding,face_model:result.model_name,class_photo:this.state.photo,gps_skip:this.state.gpsSkip};if(this.state.location){body.latitude=this.state.location.latitude;body.longitude=this.state.location.longitude;body.accuracy=this.state.location.accuracy;}const attendance=await api('/attendance',{method:'POST',body});this.stopCameras();this.setState({step:'done',result:attendance,busy:false,message:'حضور ثبت شد.'});}catch(e){this.setState({step:'liveReady',busy:false,error:(e as any).message,message:''});}}
  private async toggleVoiceRecording(){
    if(!this.state.session?.voice_message_enabled){this.setState({error:'ارسال ویس توضیحی برای این جلسه فعال نیست.'});return;}
    if(this.state.voiceRecording){this.audioRecorder?.stop();return;}
    if(!window.confirm('با ضبط و ارسال یک ویس توضیحی برای بررسی استاد موافقی؟ صدای تو برای شناسایی هویت یا محاسبه شباهت استفاده نمی‌شود.'))return;
    if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){this.setState({error:'ضبط صدا در این مرورگر در دسترس نیست.'});return;}
    try{
      this.audioStream=await navigator.mediaDevices.getUserMedia({audio:true});this.audioChunks=[];
      const mime=['audio/webm;codecs=opus','audio/webm','audio/ogg;codecs=opus'].find(t=>MediaRecorder.isTypeSupported(t));
      this.audioRecorder=mime?new MediaRecorder(this.audioStream,{mimeType:mime}):new MediaRecorder(this.audioStream);
      this.audioRecorder.ondataavailable=(e:BlobEvent)=>{if(e.data?.size)this.audioChunks.push(e.data)};
      this.audioRecorder.onstop=async()=>{
        this.audioStream?.getTracks().forEach(t=>t.stop());this.audioStream=null;
        const blob=new Blob(this.audioChunks,{type:this.audioRecorder?.mimeType||'audio/webm'});
        if(!blob.size){this.setState({voiceRecording:false,voiceBusy:false,error:'صدایی ضبط نشد؛ دوباره تلاش کن.'});return;}
        if(blob.size>5*1024*1024){this.setState({voiceRecording:false,voiceBusy:false,error:'حجم ویس بیش از ۵ مگابایت است.'});return;}
        const form=new FormData();form.append('file',blob,'voice.webm');form.append('consent','true');this.setState({voiceRecording:false,voiceBusy:true,error:'',message:'در حال ارسال ویس توضیحی…'});
        try{await api(`/voice/submit/${encodeURIComponent(this.state.code)}`,{method:'POST',body:form});this.setState({voiceSent:true,voiceBusy:false,message:'ویس توضیحی برای استاد ارسال شد.'});}
        catch(e){this.setState({voiceBusy:false,error:(e as any).message});}
      };
      this.audioRecorder.start();this.setState({voiceRecording:true,error:'',message:'در حال ضبط ویس؛ برای پایان و ارسال، دوباره دکمه را بزن.'});
    }catch(e){this.audioStream?.getTracks().forEach(t=>t.stop());this.audioStream=null;this.setState({error:(e as any).message||'دسترسی به میکروفون ناموفق بود.'});}
  }
  private async submitSummary(event:any){event.preventDefault();if(!this.state.session?.summary_enabled){this.setState({error:'خلاصه‌نویسی برای این جلسه فعال نیست.'});return;}const text=this.state.summaryText.trim();if(text.length<10){this.setState({error:'خلاصه باید حداقل ۱۰ نویسه داشته باشد.'});return;}this.setState({busy:true,error:''});try{await api(`/summary/submit/${encodeURIComponent(this.state.code)}`,{method:'POST',body:{body:text}});this.setState({summarySent:true,busy:false,message:'خلاصه درس برای استاد ارسال شد.'});}catch(e){this.setState({busy:false,error:(e as any).message});}}
  render(){return <div className="wizard-overlay"><section className="wizard-card"><header className="wizard-header"><div className="wizard-brand"><BrandMark/><div><b>ثبت حضور</b><small>حاضرینو · مسیر امن ثبت حضور</small></div></div><button className="icon-button" onClick={()=>this.props.onClose()}><Icon name="close"/></button></header><div className="wizard-steps"><span className={['code','gps','class','liveReady','live','submitting','done'].includes(this.state.step)?'active':''}><i>۱</i>کد جلسه</span><span className={['gps','class','liveReady','live','submitting','done'].includes(this.state.step)?'active':''}><i>۲</i>محیط کلاس</span><span className={['liveReady','live','submitting','done'].includes(this.state.step)?'active':''}><i>۳</i>آزمون چهره</span><span className={this.state.step==='done'?'active':''}><i>۴</i>ثبت</span></div>{this.state.error&&<StatusBar message={this.state.error} kind="error"/>}{this.state.message&&<StatusBar message={this.state.message} kind="info"/>}<div className="wizard-content">{this.state.step==='code'&&<div className="jsx-fragment"><div className="wizard-illustration"><span><Icon name="calendar" size={34}/></span><div><b>برای کدام جلسه‌ای؟</b><p>کد نمایش‌داده‌شده روی پروژکتور را وارد کن. اگر کد چرخشی فعال باشد، کد فعلی یا بازهٔ قبلی پذیرفته می‌شود.</p></div></div><Field label="کد جلسه"><input value={this.state.code} onChange={(e:any)=>this.setState({code:digitsOnly(e.target.value).slice(0,12)})} onKeyDown={(e:any)=>{if(e.key==='Enter')this.checkCode()}} dir="ltr" inputMode="numeric" autoFocus placeholder="مثلاً ۴۸۲۱۹۶"/></Field><Button className="full" onClick={()=>this.checkCode()} disabled={this.state.busy||this.state.code.length<4}>{this.state.busy?<span className="spinner"/>:'بررسی کد جلسه'} <Icon name="arrow"/></Button></div>}{this.state.step==='gps'&&<div className="jsx-fragment"><div className="wizard-illustration"><span className="green"><Icon name="pin" size={34}/></span><div><b>بررسی موقعیت مکانی</b><p>استاد GPS را برای این جلسه اجباری کرده است. دقت موقعیت باید کافی و داخل محدوده کلاس باشد.</p></div></div><Button className="full" onClick={()=>this.locate()} disabled={this.state.busy}>{this.state.busy?<span className="spinner"/>:<Icon name="pin"/>} دریافت موقعیت</Button>{this.state.session?.gps_skip_allowed&&<Button kind="secondary" className="full" onClick={()=>this.skipGps()}>اختلال GPS دارم؛ ردکردن با اجازه استاد</Button>}</div>}{this.state.step==='class'&&<div className="jsx-fragment"><div className="wizard-illustration"><span className="amber"><Icon name="camera" size={34}/></span><div><b>عکس محیط کلاس</b><p>با دوربین پشت یک عکس از محیط یا تخته بگیر. عکس برای بازبینی استاد است و پردازش چهره روی آن انجام نمی‌شود.</p></div></div><div className="camera-container"><video ref={(el:HTMLVideoElement|null)=>{this.rearVideo=el;}} autoPlay playsInline muted className={this.rearStream?'camera-video':'camera-video camera-placeholder'}/>{!this.rearStream&&<div className="camera-empty"><Icon name="camera" size={32}/><span>برای شروع، دوربین پشت را فعال کن</span></div>}<span className="camera-hint">دوربین پشت</span></div><div className="wizard-button-row">{!this.rearStream?<Button className="full" onClick={()=>this.startRearCamera()} disabled={this.state.busy}><Icon name="camera"/> فعال‌کردن دوربین پشت</Button>:<Button className="full" onClick={()=>this.captureClassPhoto()}><Icon name="check"/> ثبت عکس محیط کلاس</Button>}</div></div>}{this.state.step==='liveReady'&&<div className="jsx-fragment"><div className="wizard-illustration"><span><Icon name="scan" size={34}/></span><div><b>آزمون زندهٔ چهره</b><p>دوربین پشت بسته شده است. حالا با دوربین جلو عدد انگشت تصادفی را نشان بده و سرت را در جهت اعلام‌شده بچرخان.</p></div></div><img className="class-photo-preview" src={this.state.photo}/><Button className="full" onClick={()=>this.startLiveness()} disabled={this.state.busy}>{this.state.busy?<span className="spinner"/>:<Icon name="camera"/>} شروع آزمون با دوربین جلو</Button></div>}{this.state.step==='live'&&<div className="jsx-fragment"><div className="challenge-prompts"><div className="challenge-number"><small>این تعداد انگشت را نشان بده</small><b>{formatNumber(this.state.challenge?.fingers||0)}</b><span>انگشت</span></div><div className="challenge-turn"><span><Icon name="refresh" size={24}/></span><small>بعد از تأیید انگشت</small><b>سر به سمت {this.state.challenge?.direction==='left'?'چپ':'راست'}</b></div></div><div className="camera-container live-camera"><video ref={(el:HTMLVideoElement|null)=>{this.frontVideo=el;}} autoPlay playsInline muted className="camera-video"/><span className="camera-hint">دوربین جلو</span></div><div className="live-status"><span className="live-pulse"/><div><b>در حال بررسی زنده</b><small>{this.state.statusText||'دست و چهره را واضح داخل کادر نگه دار.'}</small></div><strong>{this.state.fingerCount===null?'—':formatNumber(this.state.fingerCount)}</strong></div><Button kind="ghost" className="full" onClick={()=>{this.stopped=true;this.stopFront();this.setState({step:'liveReady',error:'آزمون متوقف شد. دوباره شروع کن.'})}}>توقف آزمون</Button></div>}{this.state.step==='submitting'&&<div className="wizard-result"><span className="result-loader"><span className="spinner large"/></span><h3>در حال ثبت حضور…</h3><p>آزمون زنده و تطبیق چهره انجام شده؛ پاسخ سرور در حال دریافت است.</p></div>}{this.state.step==='done'&&<div className="wizard-result success-result"><span className="result-success"><Icon name="check" size={36}/></span><h3>حضور ثبت شد!</h3><p>حضور در درس «{this.state.result?.class_name}» ثبت شده است. عکس محیط کلاس برای بازبینی استاد ذخیره شد.</p><div className="result-details"><span>زمان ثبت</span><b>{this.state.result?.time||'همین حالا'}</b>{this.state.result?.distance!=null&&<div className="jsx-fragment"><span>فاصلهٔ ثبت‌شده</span><b>{formatNumber(this.state.result.distance)} متر</b></div>}<span>شباهت چهره</span><b>{Number(this.state.result?.similarity||0).toFixed(3)}</b></div>{this.state.session?.voice_message_enabled&&<div className="post-attendance-option"><div><b>ویس توضیحی (اختیاری)</b><small>فقط برای توضیح محتوایی؛ بدون شناسایی صدا</small></div><Button size="small" kind={this.state.voiceSent?'secondary':'primary'} onClick={()=>this.toggleVoiceRecording()} disabled={this.state.voiceBusy||this.state.voiceSent}>{this.state.voiceBusy?<span className="spinner"/>:this.state.voiceRecording?'پایان ضبط و ارسال':this.state.voiceSent?'ارسال شد':'ضبط ویس توضیحی'}</Button></div>}{this.state.session?.summary_enabled&&<form className="post-attendance-summary" onSubmit={(e:any)=>this.submitSummary(e)}><b>خلاصهٔ درس</b><small>نکات مهمی را که از درس یاد گرفتی بنویس.</small>{this.state.summarySent?<Badge value="ارسال شد"/>:<div className="jsx-fragment"><textarea value={this.state.summaryText} onChange={(e:any)=>this.setState({summaryText:e.target.value})} minLength={10} maxLength={5000} rows={3} placeholder="خلاصه درس (حداقل ۱۰ نویسه)…"/><Button size="small" type="submit" kind="secondary" disabled={this.state.busy}>{this.state.busy?<span className="spinner"/>:'ارسال خلاصه'}</Button></div>}</form>}<Button className="full" onClick={()=>this.props.onSuccess(this.state.result)}>بازگشت به داشبورد</Button></div>}</div></section></div>;}
}

const root=document.getElementById('root');
if(root) ReactDOM.render(<App/>,root);
