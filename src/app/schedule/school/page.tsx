'use client';
import DataReadError from '@/components/shared/DataReadError';
import { useState } from 'react';
import { useScheduleData } from '../../../hooks/useScheduleData';
import { useAuth } from '../../../context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { useConfirm } from '@/context/ConfirmContext';
import { useCourseNotes } from '../../../hooks/useCourseNotes';
import { Course, DEFAULT_COURSE_SEMESTER } from '../../../data/schedule';
import type { CourseNote } from '../../../data/courseNotes';
import LoginPrompt from '../../../components/shared/LoginPrompt';
import CourseEditor from '../../../components/schedule/school/CourseEditor';
import CourseNoteEditor from '../../../components/schedule/school/CourseNoteEditor';
import CourseNoteList from '../../../components/schedule/school/CourseNoteList';
import ActionSheet from '../../../components/shared/ActionSheet';
import { BookIcon, CalendarIcon, MoreIcon, PencilIcon, PlusIcon, SchoolIcon, TrashIcon } from '../../../components/shared/Icons';
import { LoadingSpinner } from '../../../components/shared/Loading';
import { exportToICS, CalendarEventItem } from '@/utils/icsExport';
import { getCourseTimetablePlacement, SCHOOL_PERIODS } from '@/utils/courseTimetable';
import styles from './page.module.css';

export default function SchoolSchedulePage() {
  const { user, loading: authLoading } = useAuth();

  // 學期管理狀態
  // 預設學期清單（年份往後移一年：大一 2025、大二 2026、大三 2027、大四 2028）
  const SEMESTER_OPTIONS = [
    { value: '2025-1', label: '大一上學期 (2025-1)' },
    { value: '2025-2', label: '大一下學期 (2025-2)' },
    { value: '2026-1', label: '大二上學期 (2026-1)' },
    { value: '2026-2', label: '大二下學期 (2026-2)' },
    { value: '2027-1', label: '大三上學期 (2027-1)' },
    { value: '2027-2', label: '大三下學期 (2027-2)' },
    { value: '2028-1', label: '大四上學期 (2028-1)' },
    { value: '2028-2', label: '大四下學期 (2028-2)' },
  ];
  const [selectedSemester, setSelectedSemester] = useState<string>(DEFAULT_COURSE_SEMESTER);

  // Brian 所有學期讀取個人路徑；其他帳戶讀取 shared 課表。
  const {
    courses,
    loadError,
    shifts,
    addCourse,
    deleteCourse,
    updateCourse,
    canEditCourses,
  } = useScheduleData(selectedSemester);
  const { toast } = useToast();
  const { confirm } = useConfirm();

  // 筆記管理
  const {
    notes,
    loading: notesLoading,
    addNote,
    updateNote,
    deleteNote,
    toggleCompletion,
  } = useCourseNotes();

  // 編輯器狀態
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [editorMode, setEditorMode] = useState<'add' | 'edit'>('add');
  const [hoveredCourse, setHoveredCourse] = useState<string | null>(null);
  const [activeCourseId, setActiveCourseId] = useState<string | null>(null);

  // 手機的格子太窄放不下操作鈕，改成點課程從底部叫出選單
  const [sheetCourse, setSheetCourse] = useState<Course | null>(null);
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  
  // Hook 已依選定學期完成路徑選擇與舊文件的學期補值。
  const filteredCourses = courses;
  const visibleNotes = notes.filter((note) =>
    filteredCourses.some((course) => course.id === note.courseId)
  );
  
  // 筆記編輯器狀態
  const [isNoteEditorOpen, setIsNoteEditorOpen] = useState(false);
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
  const [editingNote, setEditingNote] = useState<CourseNote | null>(null);
  const [showNotesSection, setShowNotesSection] = useState(true);
  
  // 檢查登入狀態
  if (authLoading) {
    return <LoadingSpinner />;
  }

  if (!user) {
    return <LoginPrompt />;
  }
  
  // School Schedule Configuration
  const weekDays = ['一', '二', '三', '四', '五']; // Mon-Fri only
  
  const periods = SCHOOL_PERIODS;

  // 處理新增課程
  const handleAddCourse = () => {
    if (!canEditCourses) {
      toast.warning('您沒有編輯權限');
      return;
    }
    setEditingCourse(null);
    setEditorMode('add');
    setIsEditorOpen(true);
  };

  // 點課程：手機開底部選單，桌面維持在格子上展開操作鈕
  const handleCourseSelect = (course: Course) => {
    if (window.matchMedia('(max-width: 767px)').matches) {
      setSheetCourse(course);
      return;
    }
    setActiveCourseId((currentId) => (currentId === course.id ? null : course.id));
  };

  // 處理編輯課程
  const handleEditCourse = (course: Course, e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (!canEditCourses) {
      toast.warning('您沒有編輯權限');
      return;
    }
    setEditingCourse(course);
    setEditorMode('edit');
    setIsEditorOpen(true);
  };

  // 處理刪除課程
  const handleDeleteCourse = async (course: Course, e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (!canEditCourses) {
      toast.warning('您沒有編輯權限');
      return;
    }
    const confirmed = await confirm({
      title: '刪除課程',
      message: `確定要刪除「${course.name}」嗎？`,
      confirmText: '刪除',
      danger: true,
    });
    if (confirmed) {
      deleteCourse(course.id);
    }
  };

  // 儲存課程（支援新增與編輯兩種模式）
  const handleSaveCourse = async (course: Course) => {
    if (editorMode === 'add') {
      // 新增時自動帶入目前選中學期
      await addCourse({ ...course, semester: selectedSemester });
      toast.success(`已新增「${course.name}」至 ${SEMESTER_OPTIONS.find(s => s.value === selectedSemester)?.label ?? selectedSemester}`);
    } else {
      await updateCourse(course.id, course);
    }
  };

  // 開啟筆記編輯器
  const handleOpenNoteEditor = (course: Course, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setSelectedCourse(course);
    setEditingNote(null);
    setIsNoteEditorOpen(true);
  };

  // 編輯筆記
  const handleEditNote = (note: CourseNote) => {
    const course = courses.find((c) => c.id === note.courseId);
    if (course) {
      setSelectedCourse(course);
      setEditingNote(note);
      setIsNoteEditorOpen(true);
    }
  };

  // 儲存筆記
  const handleSaveNote = async (noteData: Parameters<typeof addNote>[0]) => {
    if (editingNote) {
      await updateNote(editingNote.id, noteData);
    } else {
      await addNote(noteData);
    }
  };

  // 取得特定課程的筆記數量
  const getCourseNoteCount = (courseId: string) => {
    return visibleNotes.filter((note) => note.courseId === courseId).length;
  };

  // 匯出 .ics 行事曆
  const handleExportICS = () => {
    if (courses.length === 0) {
      toast.warning('目前課表尚無課程可匯出');
      return;
    }
    const today = new Date();
    const events: CalendarEventItem[] = [];

    // 產生日曆中未來 16 週的每週課程
    for (let week = 0; week < 16; week++) {
      courses.forEach((c) => {
        const eventDate = new Date(today);
        const dayDiff = ((c.day - today.getDay() + 7) % 7) + week * 7;
        eventDate.setDate(today.getDate() + dayDiff);

        const [startH, startM] = c.startTime.split(':').map(Number);
        const [endH, endM] = c.endTime.split(':').map(Number);

        const startDate = new Date(eventDate);
        startDate.setHours(startH, startM, 0);
        const endDate = new Date(eventDate);
        endDate.setHours(endH, endM, 0);

        events.push({
          title: `[課程] ${c.name}`,
          location: c.location,
          startDate,
          endDate,
          description: `教授: ${c.teacher || '未填寫'}`,
        });
      });
    }

    exportToICS('學校課表', events, 'school_courses.ics');
    toast.success('成功匯出學校課表 .ics 行事曆檔！');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className={`glass page-section-enter ${styles.panel}`}>
        <DataReadError message={loadError} />
          <div>
            {/* 標題列：標題 + 學期選擇器 + 功能按鈕 */}
            <div className={styles.toolbar}>
              <h2 className={`hide-on-mobile ${styles.pageTitle}`}>
                <SchoolIcon size={24} />
                學校課表
              </h2>

              <div className={styles.toolbarActions}>
                {/* 學期選擇器 */}
                <select
                  value={selectedSemester}
                  onChange={(e) => setSelectedSemester(e.target.value)}
                  aria-label="選擇學期"
                  className={styles.semesterSelect}
                >
                  {SEMESTER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                {/* 新增課程按鈕 */}
                {canEditCourses && (
                  <button
                    type="button"
                    onClick={handleAddCourse}
                    aria-label="新增課程"
                    className={styles.addButton}
                  >
                    <PlusIcon size={16} />
                    <span>新增課程</span>
                  </button>
                )}

                {/* 匯出按鈕 */}
                <button
                  type="button"
                  onClick={handleExportICS}
                  className={styles.exportButton}
                >
                  <CalendarIcon size={16} />
                  匯出行事曆 (.ics)
                </button>

                <button
                  type="button"
                  aria-label="更多操作"
                  onClick={() => setIsMoreOpen(true)}
                  className={styles.moreButton}
                >
                  <MoreIcon size={20} />
                </button>
              </div>
            </div>
            
            {/* 提示訊息 */}
            {canEditCourses && (
              <div className={styles.hint}>
                滑鼠移到或點選課程，可顯示筆記、編輯與刪除操作
              </div>
            )}
            
            <div className={styles.timetableScroll}>
              <div className={styles.timetableGrid}>
                <div className={styles.timetableCorner} />
                {weekDays.map((day, index) => (
                  <div key={day} className={styles.timetableHeader} style={{ gridColumn: index + 2 }}>
                    <span className={styles.weekPrefix}>週</span>{day}
                  </div>
                ))}
                {periods.map((period, index) => (
                  <div key={period.id} className={styles.periodLabel} style={{ gridRow: index + 2 }}>
                    <div className={styles.periodName}>
                      <span className={styles.periodLong}>{period.label}</span>
                      <span className={styles.periodShort}>{index + 1}</span>
                    </div>
                    <div className={styles.periodTime}>{period.time.replace('-', '\n')}</div>
                  </div>
                ))}
                {periods.flatMap((period, periodIndex) =>
                  Array.from({ length: 5 }, (_, dayIndex) => (
                    <div
                      key={`${dayIndex + 1}-${period.id}`}
                      className={styles.emptyCell}
                      style={{ gridColumn: dayIndex + 2, gridRow: periodIndex + 2 }}
                    />
                  ))
                )}
                {filteredCourses.map((course) => {
                  const placement = getCourseTimetablePlacement(course, periods);
                  if (!placement) return null;

                  const isCourseActive = hoveredCourse === course.id || activeCourseId === course.id;
                  return (
                    <div
                      key={course.id}
                      className={styles.courseCell}
                      onMouseEnter={() => setHoveredCourse(course.id)}
                      onMouseLeave={() => setHoveredCourse(null)}
                      onFocus={() => setHoveredCourse(course.id)}
                      onBlur={(e) => {
                        const nextTarget = e.relatedTarget;
                        if (!(nextTarget instanceof Node) || !e.currentTarget.contains(nextTarget)) {
                          setHoveredCourse(null);
                        }
                      }}
                      onClick={() => handleCourseSelect(course)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleCourseSelect(course);
                        }
                      }}
                      tabIndex={0}
                      aria-expanded={isCourseActive}
                      aria-label={`${course.name} 課程操作`}
                      style={{
                        gridColumn: placement.columnStart,
                        gridRow: `${placement.rowStart} / ${placement.rowEnd}`,
                        backgroundColor: course.color,
                        color: '#1f2937',
                        padding: '0.25rem',
                        margin: '2px',
                        borderRadius: '6px',
                        fontSize: '0.9rem',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'center',
                        alignItems: 'center',
                        boxShadow: isCourseActive ? '0 4px 12px rgba(0,0,0,0.2)' : '0 2px 4px rgba(0,0,0,0.1)',
                        zIndex: isCourseActive ? 10 : 1,
                        position: 'relative',
                        transform: isCourseActive ? 'scale(1.05)' : 'scale(1)',
                        transition: 'all 0.2s ease',
                        cursor: canEditCourses ? 'pointer' : 'default',
                      }}
                    >
                            <div className={styles.courseName}>
                              {course.name}
                            </div>
                            <div className={styles.courseLocation}>
                              {course.location}
                            </div>
                            
                            {/* 筆記數量標記 */}
                            {getCourseNoteCount(course.id) > 0 && (
                              <div className={styles.noteBadge}>
                                <BookIcon size={11} /> {getCourseNoteCount(course.id)}
                              </div>
                            )}
                            
                            {/* 桌面以 hover 顯示；手機可點選課程保留操作列 */}
                            {isCourseActive && (
                              <div className={styles.courseActions}>
                                <button 
                                  type="button"
                                  className={styles.noteButton}
                                  onClick={(e) => handleOpenNoteEditor(course, e)}
                                  title="筆記"
                                  aria-label={`${course.name} 筆記`}
                                >
                                  <BookIcon size={16} />
                                </button>
                                {canEditCourses && (
                                  <>
                                    <button 
                                      type="button"
                                      className={styles.editButton}
                                      onClick={(e) => handleEditCourse(course, e)}
                                      title="編輯"
                                      aria-label={`編輯${course.name}`}
                                    >
                                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                                        <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                                      </svg>
                                    </button>
                                    <button 
                                      type="button"
                                      className={styles.deleteButton}
                                      onClick={(e) => handleDeleteCourse(course, e)}
                                      title="刪除"
                                      aria-label={`刪除${course.name}`}
                                    >
                                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <polyline points="3 6 5 6 21 6" />
                                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                                      </svg>
                                    </button>
                                  </>
                                )}
                              </div>
                            )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
      </div>

      {/* 課程筆記區塊 */}
      <div id="course-notes" className="glass page-section-enter page-section-enter-delay-1" style={{ padding: 'var(--spacing-lg)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <h3 style={{ fontSize: '1.3rem', margin: 0 }}>
            課程筆記
            {visibleNotes.length > 0 && (
              <span style={{ fontSize: '0.9rem', marginLeft: '8px', opacity: 0.7 }}>
                ({visibleNotes.length})
              </span>
            )}
          </h3>
          <button
            className={styles.toggleButton}
            onClick={() => setShowNotesSection(!showNotesSection)}
          >
            {showNotesSection ? '收合 ▲' : '展開 ▼'}
          </button>
        </div>

        {showNotesSection && (
          <>
            {notesLoading ? (
              <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
                載入筆記中...
              </div>
            ) : (
              <CourseNoteList
                notes={visibleNotes}
                onEdit={handleEditNote}
                onDelete={deleteNote}
                onToggleComplete={toggleCompletion}
              />
            )}
          </>
        )}
      </div>

      {/* 手機：點課程後的資訊與操作 */}
      {sheetCourse && (
        <ActionSheet
          title={sheetCourse.name}
          onClose={() => setSheetCourse(null)}
          actions={[
            { id: 'note', label: '新增筆記', Icon: BookIcon, onSelect: () => handleOpenNoteEditor(sheetCourse) },
            ...(canEditCourses ? [
              { id: 'edit', label: '編輯課程', Icon: PencilIcon, onSelect: () => handleEditCourse(sheetCourse) },
              { id: 'delete', label: '刪除課程', Icon: TrashIcon, danger: true, onSelect: () => void handleDeleteCourse(sheetCourse) },
            ] : []),
          ]}
        >
          <dl className={styles.sheetSummary}>
            <div><dt>時間</dt><dd>週{weekDays[sheetCourse.day - 1] ?? ''} {sheetCourse.startTime}–{sheetCourse.endTime}</dd></div>
            {sheetCourse.location && <div><dt>教室</dt><dd>{sheetCourse.location}</dd></div>}
            {sheetCourse.teacher && <div><dt>教師</dt><dd>{sheetCourse.teacher}</dd></div>}
            <div><dt>筆記</dt><dd>{getCourseNoteCount(sheetCourse.id)} 則</dd></div>
          </dl>
        </ActionSheet>
      )}

      {/* 手機：次要操作 */}
      {isMoreOpen && (
        <ActionSheet
          title="學校課表"
          onClose={() => setIsMoreOpen(false)}
          actions={[{ id: 'ics', label: '匯出行事曆 (.ics)', Icon: CalendarIcon, onSelect: handleExportICS }]}
        />
      )}

      {/* 課程編輯器 */}
      <CourseEditor
        isOpen={isEditorOpen}
        onClose={() => {
          setIsEditorOpen(false);
          setEditingCourse(null);
        }}
        onSave={handleSaveCourse}
        course={editingCourse}
        mode={editorMode}
        existingCourses={courses}
        existingShifts={shifts}
      />

      {/* 筆記編輯器 */}
      {isNoteEditorOpen && selectedCourse && (
        <CourseNoteEditor
          courseId={selectedCourse.id}
          courseName={selectedCourse.name}
          note={editingNote || undefined}
          onSave={handleSaveNote}
          onCancel={() => {
            setIsNoteEditorOpen(false);
            setSelectedCourse(null);
            setEditingNote(null);
          }}
        />
      )}
    </div>
  );
}
