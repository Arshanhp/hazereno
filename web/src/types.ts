type Role = 'guest' | 'student' | 'teacher' | 'admin';
type Student = { student_number: string; first_name: string; last_name: string };
type Course = { id: number; course_code: string; name: string };
type StudentClass = {
  course_id: number; course_name: string; course_code: string; session_id: number | null; session_code: string | null;
  start_time?: number; end_time?: number; is_active?: number; status: string; method?: string;
  rotating_code_enabled?: boolean; rotating_code_interval_seconds?: number; session_active?: boolean;
};
type TeacherSession = { id: number; session_code: string; course_name: string; radius: number; present_count: number; active: boolean; start: string; remaining_seconds: number };
type AppMessage = { id: number; source: string; course_id?: number; session_id?: number; kind?: string; body: string; created_at: number; read_at?: number | null; excuse_request?: { id: number; status: 'pending' | 'approved' | 'rejected'; reason: string } };
type FaceReference = { requires_reregistration: boolean; reason?: string; model_name?: string; face_model?: string; face_embeddings?: number[][]; dimensions?: number; threshold?: number };
type AttendanceRecord = { student_id: number | null; student_number: string; name: string; time: string; distance: number | null; similarity: number | null; has_photo: boolean; status: string; method: string; manual_reason: string | null };
type ExcuseRequest = { id: number; reason: string; status: 'pending' | 'approved' | 'rejected'; created: string; reviewed?: string | null; review_note?: string | null; student_id: number; student_number: string; first_name: string; last_name: string };
type SummaryRecord = { id: number; body: string; status: string; status_label: string; created: string; review_note?: string; student_id: number; student_number: string; first_name: string; last_name: string };
type VoiceRecord = { id: number; kind: string; status: string; created_at: number; student_id: number; student_number: string; first_name: string; last_name: string };
type FeatureSetting = { key: string; title: string; settings: { enabled?: boolean; interval_seconds?: number; [key: string]: any }; defaults: Record<string, any> };
type ApiError = { detail?: string | { code?: string; message?: string; retry?: boolean } | any[] };
