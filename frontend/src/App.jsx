import { useEffect, useRef, useState } from 'react'

const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '')
const USER_STORAGE_KEY = 'flashcard_user'
const MODE_STORAGE_KEY = 'flashcard_mode'
const TOKEN_STORAGE_KEY = 'flashcard_token'

// 全局请求封装：自动携带 Bearer Token，Token 失效时统一退出登录
async function apiFetch(path, options = {}) {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY)
  const headers = new Headers(options.headers || {})
  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  const response = await fetch(`${API_BASE}${path}`, { ...options, headers })

  const isAuthRequest = path === '/api/auth/login' || path === '/api/auth/register'
  if (response.status === 401 && token && !isAuthRequest) {
    localStorage.removeItem(TOKEN_STORAGE_KEY)
    localStorage.removeItem(USER_STORAGE_KEY)
    localStorage.removeItem(MODE_STORAGE_KEY)
    window.location.reload()
  }

  return response
}

function getStoredUser() {
  try {
    // 旧版本只有用户信息、没有 Token，视为未登录
    if (!localStorage.getItem(TOKEN_STORAGE_KEY)) return null
    const raw = localStorage.getItem(USER_STORAGE_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

const TABS = [
  { key: 'draw', label: '课堂提问' },
  { key: 'stats', label: '学情记录' },
  { key: 'questions', label: '我的题库' },
]

const TONES = {
  slate: 'text-slate-900',
  indigo: 'text-indigo-600',
  emerald: 'text-emerald-600',
  rose: 'text-rose-600',
}

function AutoGrowTextarea({ value, onChange, className = '', ...props }) {
  const textareaRef = useRef(null)

  useEffect(() => {
    const textarea = textareaRef.current
    if (!textarea) return
    textarea.style.height = 'auto'
    textarea.style.height = `${textarea.scrollHeight}px`
  }, [value])

  return (
    <textarea
      ref={textareaRef}
      rows={1}
      value={value}
      onChange={onChange}
      className={`resize-none overflow-hidden ${className}`}
      {...props}
    />
  )
}

function StatCard({ label, value, suffix, tone = 'slate' }) {
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
      <p className="text-sm text-slate-500">{label}</p>
      <p className={`mt-3 text-3xl font-bold tracking-tight ${TONES[tone]}`}>
        {value}
        {suffix && <span className="ml-1 text-base font-semibold text-slate-400">{suffix}</span>}
      </p>
    </div>
  )
}

function formatTime(value) {
  if (!value) return '—'
  const hasZone = /[zZ]$|[+-]\d{2}:\d{2}$/.test(value)
  return new Date(hasZone ? value : `${value}Z`).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

function AuthPage({ onAuth }) {
  const [mode, setMode] = useState('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState('teacher')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(event) {
    event.preventDefault()

    const name = username.trim()
    if (name.length < 3) {
      setError('用户名至少需要 3 个字符')
      return
    }
    if (password.length < (mode === 'register' ? 6 : 1)) {
      setError('密码至少需要 6 个字符')
      return
    }

    setLoading(true)
    setError('')
    try {
      const res = await apiFetch(`/api/auth/${mode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: name, password, role }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        const detail = Array.isArray(data.detail) ? data.detail[0]?.msg : data.detail
        throw new Error(detail || `请求失败（状态码 ${res.status}）`)
      }
      onAuth(data)
    } catch (err) {
      setError(err.message || '操作失败，请稍后重试')
    } finally {
      setLoading(false)
    }
  }

  const inputClass =
    'w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-700 outline-none transition focus:border-indigo-300 focus:bg-white focus:ring-2 focus:ring-indigo-100'

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-slate-50 px-4 py-10">
      <div className="pointer-events-none absolute -left-20 top-10 h-72 w-72 rounded-full bg-sky-200/60 blur-3xl" />
      <div className="pointer-events-none absolute -right-16 bottom-0 h-80 w-80 rounded-full bg-violet-200/60 blur-3xl" />

      <div className="relative w-full max-w-md">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-500 to-violet-600 text-base font-black text-white shadow-lg shadow-violet-300/50">
            FC
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">课堂互动抽认卡</h1>
          <p className="mt-1 text-sm text-slate-500">登录后开始你的课堂互动</p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xl shadow-slate-200/60 sm:p-8">
          <div className="mb-6 flex rounded-xl bg-slate-100 p-1">
            {['login', 'register'].map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setMode(key)
                  setError('')
                }}
                className={`flex-1 rounded-lg py-2 text-sm font-semibold transition ${
                  mode === key
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                {key === 'login' ? '登录' : '注册'}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="username" className="mb-1.5 block text-sm font-medium text-slate-600">
                用户名
              </label>
              <input
                id="username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                autoComplete="username"
                placeholder="请输入用户名"
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-slate-600">
                密码
              </label>
              <input
                id="password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                placeholder="至少 6 位"
                className={inputClass}
              />
            </div>

            {mode === 'register' && (
              <div>
                <label htmlFor="role" className="mb-1.5 block text-sm font-medium text-slate-600">
                  身份
                </label>
                <select
                  id="role"
                  value={role}
                  onChange={(event) => setRole(event.target.value)}
                  className={inputClass}
                >
                  <option value="teacher">教师</option>
                  <option value="student">学生</option>
                </select>
              </div>
            )}

            {error && (
              <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600">{error}</p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-gradient-to-r from-sky-500 to-violet-600 py-3 text-base font-bold text-white shadow-lg shadow-violet-200 transition hover:from-sky-400 hover:to-violet-500 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? '处理中...' : mode === 'login' ? '登录' : '注册并登录'}
            </button>
          </form>

          <p className="mt-4 text-center text-xs text-slate-400">
            {mode === 'login' ? '还没有账号？点击上方「注册」创建' : '注册成功后会自动登录'}
          </p>
        </div>
      </div>
    </div>
  )
}

function App() {
  const [user, setUser] = useState(getStoredUser)
  const [appMode, setAppMode] = useState(() => {
    const savedMode = localStorage.getItem(MODE_STORAGE_KEY)
    if (savedMode === 'teacher' || savedMode === 'personal') return savedMode
    return getStoredUser()?.role === 'student' ? 'personal' : 'teacher'
  })

  const [tab, setTab] = useState('draw')
  const [isSidebarOpen, setIsSidebarOpen] = useState(true)
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const userMenuRef = useRef(null)

  const [loading, setLoading] = useState(false)
  const [recording, setRecording] = useState(false)
  const [recorded, setRecorded] = useState(false)
  const [result, setResult] = useState(null)
  const [answerVisible, setAnswerVisible] = useState(false)
  const [presentationOpen, setPresentationOpen] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [toast, setToast] = useState('')

  const [records, setRecords] = useState([])
  const [statsLoading, setStatsLoading] = useState(false)
  const [statsError, setStatsError] = useState('')
  const [period, setPeriod] = useState('all')
  const [exporting, setExporting] = useState(false)
  const [wrongRecords, setWrongRecords] = useState([])
  const [wrongLoading, setWrongLoading] = useState(false)
  const [wrongError, setWrongError] = useState('')
  const [masteringId, setMasteringId] = useState(null)
  const [wrongSearch, setWrongSearch] = useState('')
  const [wrongSort, setWrongSort] = useState('desc')
  const [questionBank, setQuestionBank] = useState([])
  const [questionTotal, setQuestionTotal] = useState(0)
  const [questionPage, setQuestionPage] = useState(1)
  const [questionPageSize, setQuestionPageSize] = useState(20)
  const [questionSearch, setQuestionSearch] = useState('')
  const [questionLoading, setQuestionLoading] = useState(false)
  const [questionError, setQuestionError] = useState('')
  const [deletingQuestionId, setDeletingQuestionId] = useState(null)
  const [questionTypeFilter, setQuestionTypeFilter] = useState('')
  const [questionSourceFilter, setQuestionSourceFilter] = useState('')
  const [questionSources, setQuestionSources] = useState([])
  const [editingQuestion, setEditingQuestion] = useState(null)
  const [editQuestionText, setEditQuestionText] = useState('')
  const [editAnswerText, setEditAnswerText] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)
  const [editError, setEditError] = useState('')

  const [uploadOpen, setUploadOpen] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [importing, setImporting] = useState(false)
  const [questionCount, setQuestionCount] = useState(5)
  const [cardType, setCardType] = useState('preview')
  const [sourceName, setSourceName] = useState('')
  const [importingStudents, setImportingStudents] = useState(false)
  const [studentImportError, setStudentImportError] = useState('')
  const [classNameInput, setClassNameInput] = useState('默认班级')
  const [drawClassName, setDrawClassName] = useState('')
  const [personalDrawMode, setPersonalDrawMode] = useState('all')
  const [studentsOpen, setStudentsOpen] = useState(false)
  const [students, setStudents] = useState([])
  const [studentClasses, setStudentClasses] = useState([])
  const [studentClassFilter, setStudentClassFilter] = useState('')
  const [studentsLoading, setStudentsLoading] = useState(false)
  const [studentsError, setStudentsError] = useState('')
  const [studentCreateOpen, setStudentCreateOpen] = useState(false)
  const [newStudentName, setNewStudentName] = useState('')
  const [newStudentClassName, setNewStudentClassName] = useState('默认班级')
  const [creatingStudent, setCreatingStudent] = useState(false)
  const [studentCreateError, setStudentCreateError] = useState('')
  const [teacherStudentsOpen, setTeacherStudentsOpen] = useState(false)
  const [inviteCode, setInviteCode] = useState('')
  const [inviteLoading, setInviteLoading] = useState(false)
  const [inviteError, setInviteError] = useState('')
  const [boundStudents, setBoundStudents] = useState([])
  const [boundLoading, setBoundLoading] = useState(false)
  const [boundError, setBoundError] = useState('')
  const [bindTeacherOpen, setBindTeacherOpen] = useState(false)
  const [bindCode, setBindCode] = useState('')
  const [binding, setBinding] = useState(false)
  const [bindError, setBindError] = useState('')
  const [importTeacherOpen, setImportTeacherOpen] = useState(false)
  const [boundTeachers, setBoundTeachers] = useState([])
  const [boundTeachersLoading, setBoundTeachersLoading] = useState(false)
  const [boundTeachersError, setBoundTeachersError] = useState('')
  const [selectedImportTeacher, setSelectedImportTeacher] = useState(null)
  const [importSourcesOpen, setImportSourcesOpen] = useState(false)
  const [teacherSources, setTeacherSources] = useState([])
  const [teacherSourcesLoading, setTeacherSourcesLoading] = useState(false)
  const [teacherSourcesError, setTeacherSourcesError] = useState('')
  const [selectedSources, setSelectedSources] = useState([])
  const [importingQuestions, setImportingQuestions] = useState(false)
  const [importStudentOpen, setImportStudentOpen] = useState(false)
  const [studentFile, setStudentFile] = useState(null)
  const [uploadError, setUploadError] = useState('')
  const [uploadedName, setUploadedName] = useState('')
  const [uploadedSource, setUploadedSource] = useState('')
  const [uploadedQuestions, setUploadedQuestions] = useState([])
  const [uploadProgress, setUploadProgress] = useState(0)
  const [uploadStage, setUploadStage] = useState('')

  useEffect(() => {
    if (!presentationOpen) return

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setPresentationOpen(false)
      }
    }

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [presentationOpen])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(''), 2200)
    return () => clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    if (!userMenuOpen) return
    function handleClickOutside(event) {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target)) {
        setUserMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [userMenuOpen])

  useEffect(() => {
    if (!user || appMode !== 'teacher') {
      setStudentClasses([])
      setDrawClassName('')
      return
    }
    loadStudentClasses()
  }, [user?.id, appMode])

  useEffect(() => {
    if (tab === 'stats') {
      loadRecords()
    }
    if (tab === 'wrong') {
      loadWrongRecords()
    }
  }, [tab, period, appMode])

  useEffect(() => {
    if (tab === 'questions') {
      loadQuestionBank()
    }
  }, [tab, questionPage, questionPageSize, questionTypeFilter, questionSourceFilter, appMode])

  useEffect(() => {
    if (tab !== 'questions') return
    apiFetch('/api/questions/sources')
      .then((res) => res.ok ? res.json() : [])
      .then(setQuestionSources)
      .catch(() => setQuestionSources([]))
  }, [tab, appMode])

  async function loadQuestionBank(page = questionPage, keyword = questionSearch) {
    setQuestionLoading(true)
    setQuestionError('')
    try {
      const res = await apiFetch(`/api/questions?page=${page}&page_size=${questionPageSize}&keyword=${encodeURIComponent(keyword)}&type=${questionTypeFilter}&source_file=${encodeURIComponent(questionSourceFilter)}`)
      if (!res.ok) {
        throw new Error(`加载失败（状态码 ${res.status}）`)
      }
      const data = await res.json()
      setQuestionBank(data.items)
      setQuestionTotal(data.total)
    } catch (err) {
      setQuestionError(err.message || '题库加载失败，请稍后重试')
    } finally {
      setQuestionLoading(false)
    }
  }

  function handleEditQuestion(item) {
    setEditingQuestion(item)
    setEditQuestionText(item.question)
    setEditAnswerText(item.answer)
    setEditError('')
  }

  async function handleSaveQuestionEdit() {
    if (!editQuestionText.trim()) {
      setEditError('题目内容不能为空')
      return
    }
    setSavingEdit(true)
    setEditError('')
    try {
      const res = await apiFetch(`/api/questions/${editingQuestion.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: editQuestionText.trim(), answer: editAnswerText.trim() }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.detail || `修改失败（状态码 ${res.status}）`)
      }
      setEditingQuestion(null)
      setToast('修改成功')
      await loadQuestionBank()
    } catch (err) {
      setEditError(err.message || '修改失败，请稍后重试')
    } finally {
      setSavingEdit(false)
    }
  }

  async function handleDeleteQuestion(questionId) {
    if (!window.confirm('确定删除这道题目吗？相关答题记录也会一并删除。')) return
    setDeletingQuestionId(questionId)
    try {
      const res = await apiFetch(`/api/questions/${questionId}`, { method: 'DELETE' })
      if (!res.ok) {
        throw new Error(`删除失败（状态码 ${res.status}）`)
      }
      setToast('题目已删除')
      await loadQuestionBank()
    } catch (err) {
      setQuestionError(err.message || '删除失败，请稍后重试')
    } finally {
      setDeletingQuestionId(null)
    }
  }

  async function loadWrongRecords() {
    setWrongLoading(true)
    setWrongError('')
    try {
      const res = await apiFetch('/api/records/my-wrong')
      if (!res.ok) {
        throw new Error(`加载失败（状态码 ${res.status}）`)
      }
      setWrongRecords(await res.json())
    } catch (err) {
      setWrongError(err.message || '错题本加载失败，请稍后重试')
    } finally {
      setWrongLoading(false)
    }
  }

  async function handleMasterWrong(questionId) {
    setMasteringId(questionId)
    setWrongError('')
    try {
      const res = await apiFetch(`/api/records/my-wrong/${questionId}`, { method: 'DELETE' })
      if (!res.ok) {
        throw new Error(`操作失败（状态码 ${res.status}）`)
      }
      setWrongRecords((previous) => previous.filter((item) => item.question_id !== questionId))
      setToast('已移出错题本')
    } catch (err) {
      setWrongError(err.message || '操作失败，请稍后重试')
    } finally {
      setMasteringId(null)
    }
  }

  async function loadRecords() {
    setStatsLoading(true)
    setStatsError('')
    try {
      const res = await apiFetch(`/api/records?period=${period}`)
      if (!res.ok) {
        throw new Error(`加载失败（状态码 ${res.status}）`)
      }
      setRecords(await res.json())
    } catch (err) {
      setStatsError(err.message || '加载失败，请稍后重试')
    } finally {
      setStatsLoading(false)
    }
  }

  async function handleExportRecords() {
    setExporting(true)
    setStatsError('')
    try {
      const res = await apiFetch(`/api/records/export?period=${period}`)
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.detail || `导出失败（状态码 ${res.status}）`)
      }

      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `学情记录_${period === 'today' ? '今天' : '全部'}.xlsx`
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
      setToast('Excel 导出成功')
    } catch (err) {
      setStatsError(err.message || '导出失败，请稍后重试')
    } finally {
      setExporting(false)
    }
  }

  async function handleDraw() {
    setLoading(true)
    setError('')
    setAnswerVisible(false)
    try {
      const params = new URLSearchParams({ personal: String(appMode === 'personal') })
      if (appMode === 'teacher' && drawClassName) {
        params.set('class_name', drawClassName)
      }
      if (appMode === 'personal' && personalDrawMode === 'wrong') {
        params.set('only_wrong', 'true')
      }
      const res = await apiFetch(`/api/generate_question?${params.toString()}`, {
        method: 'POST',
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        const detail = data.detail || `请求失败（状态码 ${res.status}）`
        if (detail.includes('题库为空')) {
          setResult(null)
          setNotice('题库为空，请先上传题目')
          return
        }
        if (detail.includes('没有错题')) {
          setResult(null)
          setAnswerVisible(false)
          setToast(detail)
          return
        }
        throw new Error(detail)
      }
      setResult(await res.json())
      setRecorded(false)
    } catch (err) {
      setResult(null)
      setError(err.message || '抽取失败，请稍后重试')
    } finally {
      setLoading(false)
    }
  }

  async function handleRecord(isCorrect) {
    if (!result) return
    setRecording(true)
    setError('')
    try {
      const res = await apiFetch('/api/record_answer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          student: appMode === 'personal' ? user.username : result.student,
          question: result.question,
          is_correct: isCorrect,
        }),
      })
      if (!res.ok) {
        throw new Error(`记录失败（状态码 ${res.status}）`)
      }
      const data = await res.json()
      setToast(data.message || '记录成功')
      setRecorded(true)
      if (!presentationOpen) {
        setResult(null)
        setAnswerVisible(false)
      }
    } catch (err) {
      setError(err.message || '记录失败，请稍后重试')
    } finally {
      setRecording(false)
    }
  }

  async function handleUpload(event) {
    const file = event.target.files?.[0]
    event.target.value = '' // 允许重复选择同一个文件
    if (!file) return

    const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase()
    if (!['.docx', '.pptx', '.xlsx'].includes(ext)) {
      setUploadError('仅支持 .docx、.pptx、.xlsx 文件')
      return
    }

    setUploading(true)
    setUploadError('')
    setUploadProgress(0)
    setUploadStage('正在上传文件...')
    try {
      const formData = new FormData()
      formData.append('file', file)
      const count = Math.min(20, Math.max(1, Number(questionCount) || 5))
      formData.append('count', String(count))
      formData.append('card_type', cardType)
      const source = sourceName.trim() || file.name
      setSourceName(source)
      formData.append('source_file', source)

      const res = await apiFetch('/api/upload', {
        method: 'POST',
        body: formData,
      })
      const created = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(created.detail || `上传失败（状态码 ${res.status}）`)
      }
      if (!created.task_id) {
        throw new Error('后端未返回任务 ID')
      }

      let result = null
      // 轮询任务状态，进度条展示后端返回的真实阶段
      while (true) {
        await new Promise((resolve) => setTimeout(resolve, 800))
        const statusRes = await apiFetch(`/api/upload/tasks/${created.task_id}`)
        const statusData = await statusRes.json().catch(() => ({}))
        if (!statusRes.ok) {
          throw new Error(statusData.detail || `进度查询失败（状态码 ${statusRes.status}）`)
        }

        setUploadProgress(statusData.progress ?? 0)
        setUploadStage(statusData.stage || '')

        if (statusData.status === 'success') {
          result = statusData.result
          break
        }
        if (statusData.status === 'error') {
          throw new Error(statusData.error || '生成失败，请稍后重试')
        }
      }

      setUploadedName(result?.filename || file.name)
      setUploadedSource(result?.source_file || source)
      setUploadedQuestions(
        (result?.questions || []).map((item) => ({ ...item, selected: true }))
      )
    } catch (err) {
      setUploadedName('')
      setUploadedQuestions([])
      setUploadError(err.message || '上传失败，请稍后重试')
    } finally {
      setUploading(false)
    }
  }

  async function loadStudents(className = studentClassFilter) {
    setStudentsLoading(true)
    setStudentsError('')
    try {
      const query = className.trim() ? `?class_name=${encodeURIComponent(className.trim())}` : ''
      const res = await apiFetch(`/api/students${query}`)
      const data = await res.json().catch(() => [])
      if (!res.ok) {
        throw new Error(data.detail || `名单加载失败（状态码 ${res.status}）`)
      }
      setStudents(data)
    } catch (err) {
      setStudentsError(err.message || '名单加载失败，请稍后重试')
    } finally {
      setStudentsLoading(false)
    }
  }

  async function loadStudentClasses() {
    try {
      const res = await apiFetch('/api/students/classes')
      const data = await res.json().catch(() => [])
      if (!res.ok) throw new Error('班级列表加载失败')
      setStudentClasses(data)
      setDrawClassName((current) => data.includes(current) ? current : (data[0] || ''))
      return data
    } catch {
      setStudentClasses([])
      setDrawClassName('')
      return []
    }
  }

  function handleViewStudents() {
    setStudentsOpen(true)
    setStudentClassFilter('')
    loadStudents('')
    loadStudentClasses()
  }

  function handleStudentClassChange(event) {
    const className = event.target.value
    setStudentClassFilter(className)
    loadStudents(className)
  }

  function handleOpenStudentImport() {
    setUserMenuOpen(false)
    setClassNameInput(studentClasses[0] || '')
    setStudentFile(null)
    setStudentImportError('')
    setStudentCreateError('')
    setNewStudentName('')
    setImportStudentOpen(true)
    loadStudentClasses().then((classes) => {
      if (classes.length > 0) {
        setClassNameInput((current) => current || classes[0])
      }
    })
  }

  function handleSelectStudentFile(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase()
    if (!['.xlsx', '.txt'].includes(ext)) {
      setStudentImportError('仅支持 .xlsx 或 .txt 学生名单文件')
      setStudentFile(null)
      return
    }

    setStudentFile(file)
    setStudentImportError('')
  }

  async function handleStartImportStudents() {
    if (!studentFile) {
      setStudentImportError('请先选择学生名单文件')
      return
    }

    setImportingStudents(true)
    setStudentImportError('')
    try {
      const formData = new FormData()
      formData.append('file', studentFile)
      formData.append('class_name', classNameInput.trim() || '默认班级')
      const res = await apiFetch('/api/import_students', {
        method: 'POST',
        body: formData,
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.detail || `名单导入失败（状态码 ${res.status}）`)
      }
      setToast(data.message || '学生名单导入成功')
      setStudentFile(null)
      await loadStudentClasses()
    } catch (err) {
      setStudentImportError(err.message || '名单导入失败，请稍后重试')
    } finally {
      setImportingStudents(false)
    }
  }

  async function handleCreateStudent(event) {
    event.preventDefault()
    const name = newStudentName.trim()
    const className = classNameInput.trim() || '默认班级'
    if (!name) {
      setStudentCreateError('请输入学生姓名')
      return
    }

    setCreatingStudent(true)
    setStudentCreateError('')
    try {
      const res = await apiFetch('/api/students', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, class_name: className }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        const detail = Array.isArray(data.detail) ? data.detail[0]?.msg : data.detail
        throw new Error(detail || `添加失败（状态码 ${res.status}）`)
      }

      setImportStudentOpen(false)
      setStudentFile(null)
      setToast('添加成功')
      await Promise.all([loadStudents(), loadStudentClasses()])
    } catch (err) {
      setStudentCreateError(err.message || '添加失败，请稍后重试')
    } finally {
      setCreatingStudent(false)
    }
  }

  async function loadInviteCode() {
    setInviteLoading(true)
    setInviteError('')
    try {
      const res = await apiFetch('/api/teacher/invite-code')
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.detail || `邀请码加载失败（状态码 ${res.status}）`)
      }
      setInviteCode(data.invite_code || '')
    } catch (err) {
      setInviteError(err.message || '邀请码加载失败，请稍后重试')
    } finally {
      setInviteLoading(false)
    }
  }

  async function handleResetInviteCode() {
    setInviteLoading(true)
    setInviteError('')
    try {
      const res = await apiFetch('/api/teacher/invite-code', { method: 'POST' })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.detail || `邀请码重置失败（状态码 ${res.status}）`)
      }
      setInviteCode(data.invite_code || '')
      setToast('邀请码已重置')
    } catch (err) {
      setInviteError(err.message || '邀请码重置失败，请稍后重试')
    } finally {
      setInviteLoading(false)
    }
  }

  async function loadBoundStudents() {
    setBoundLoading(true)
    setBoundError('')
    try {
      const res = await apiFetch('/api/teacher/students')
      const data = await res.json().catch(() => [])
      if (!res.ok) {
        throw new Error(data.detail || `学生列表加载失败（状态码 ${res.status}）`)
      }
      setBoundStudents(data)
    } catch (err) {
      setBoundError(err.message || '学生列表加载失败，请稍后重试')
    } finally {
      setBoundLoading(false)
    }
  }

  function handleOpenTeacherStudents() {
    setTeacherStudentsOpen(true)
    loadInviteCode()
    loadBoundStudents()
  }

  async function handleCopyInviteCode() {
    if (!inviteCode) return
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(inviteCode)
      } else {
        const input = document.createElement('textarea')
        input.value = inviteCode
        document.body.appendChild(input)
        input.select()
        document.execCommand('copy')
        input.remove()
      }
      setToast('邀请码已复制')
    } catch {
      setToast('复制失败，请手动复制')
    }
  }

  function handleOpenBindTeacher() {
    setBindCode('')
    setBindError('')
    setBindTeacherOpen(true)
  }

  async function handleBindTeacher(event) {
    event.preventDefault()
    const code = bindCode.trim()
    if (!/^\d{6}$/.test(code)) {
      setBindError('请输入 6 位数字邀请码')
      return
    }

    setBinding(true)
    setBindError('')
    try {
      const res = await apiFetch('/api/student/bind', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ invite_code: code }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        const detail = Array.isArray(data.detail) ? data.detail[0]?.msg : data.detail
        throw new Error(detail || `绑定失败（状态码 ${res.status}）`)
      }
      setBindTeacherOpen(false)
      setToast(data.message || '绑定成功')
    } catch (err) {
      setBindError(err.message || '绑定失败，请稍后重试')
    } finally {
      setBinding(false)
    }
  }

  async function loadBoundTeachers() {
    setBoundTeachersLoading(true)
    setBoundTeachersError('')
    try {
      const res = await apiFetch('/api/student/teachers')
      const data = await res.json().catch(() => [])
      if (!res.ok) {
        throw new Error(data.detail || `教师列表加载失败（状态码 ${res.status}）`)
      }
      setBoundTeachers(data)
    } catch (err) {
      setBoundTeachersError(err.message || '教师列表加载失败，请稍后重试')
    } finally {
      setBoundTeachersLoading(false)
    }
  }

  function handleOpenImportTeacher() {
    setImportTeacherOpen(true)
    setSelectedImportTeacher(null)
    setSelectedSources([])
    setTeacherSources([])
    setTeacherSourcesError('')
    loadBoundTeachers()
  }

  async function handleSelectImportTeacher(teacher) {
    setSelectedImportTeacher(teacher)
    setTeacherSources([])
    setSelectedSources([])
    setTeacherSourcesError('')
    setImportTeacherOpen(false)
    setImportSourcesOpen(true)
    setTeacherSourcesLoading(true)
    try {
      const res = await apiFetch(`/api/student/teachers/${teacher.id}/sources`)
      const data = await res.json().catch(() => [])
      if (!res.ok) {
        throw new Error(data.detail || `分类加载失败（状态码 ${res.status}）`)
      }
      setTeacherSources(data)
    } catch (err) {
      setTeacherSourcesError(err.message || '分类加载失败，请稍后重试')
    } finally {
      setTeacherSourcesLoading(false)
    }
  }

  function handleToggleSource(source) {
    setSelectedSources((previous) =>
      previous.includes(source)
        ? previous.filter((item) => item !== source)
        : [...previous, source]
    )
  }

  function handleToggleAllSources() {
    setSelectedSources((previous) =>
      previous.length === teacherSources.length ? [] : [...teacherSources]
    )
  }

  async function handleConfirmImport() {
    if (!selectedImportTeacher || selectedSources.length === 0) return
    setImportingQuestions(true)
    setTeacherSourcesError('')
    try {
      const res = await apiFetch(
        `/api/student/teachers/${selectedImportTeacher.id}/import-questions`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ source_files: selectedSources }),
        }
      )
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        const detail = Array.isArray(data.detail) ? data.detail[0]?.msg : data.detail
        throw new Error(detail || `导入失败（状态码 ${res.status}）`)
      }
      setImportSourcesOpen(false)
      setToast(data.message || '题库导入成功')
      setQuestionPage(1)
      await loadQuestionBank(1, questionSearch)
    } catch (err) {
      setTeacherSourcesError(err.message || '导入失败，请稍后重试')
    } finally {
      setImportingQuestions(false)
    }
  }

  function updateUploadedQuestion(index, field, value) {
    setUploadedQuestions((previous) =>
      previous.map((item, itemIndex) =>
        itemIndex === index ? { ...item, [field]: value } : item
      )
    )
  }

  function removeUploadedQuestion(index) {
    setUploadedQuestions((previous) => previous.filter((_, itemIndex) => itemIndex !== index))
  }

  function resetUpload() {
    setUploadedName('')
    setUploadedSource('')
    setSourceName('')
    setUploadedQuestions([])
    setUploadError('')
    setUploadProgress(0)
    setUploadStage('')
  }

  async function handleImport() {
    const selectedQuestions = uploadedQuestions
      .filter((item) => item.selected)
      .map((item) => ({
        question: item.question.trim(),
        answer: item.answer.trim(),
      }))

    if (selectedQuestions.length === 0) {
      setUploadError('请至少勾选一道题目')
      return
    }
    if (selectedQuestions.some((item) => !item.question)) {
      setUploadError('题目内容不能为空，请修改后再保存')
      return
    }

    setImporting(true)
    setUploadError('')
    try {
      const res = await apiFetch('/api/import_questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          questions: selectedQuestions,
          card_type: cardType,
          source_file: uploadedSource || uploadedName,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.detail || `导入失败（状态码 ${res.status}）`)
      }

      setToast(`导入成功！${data.message}`)
      setUploadOpen(false)
      setUploadedName('')
      setUploadedQuestions([])
    } catch (err) {
      setUploadError(err.message || '导入失败，请稍后重试')
    } finally {
      setImporting(false)
    }
  }

  function handleAuth(authData) {
    localStorage.setItem(TOKEN_STORAGE_KEY, authData.access_token)
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(authData.user))
    setUser(authData.user)
    const initialMode = authData.user.role === 'student' ? 'personal' : 'teacher'
    localStorage.setItem(MODE_STORAGE_KEY, initialMode)
    setAppMode(initialMode)
  }

  function handleModeChange(nextMode) {
    if (nextMode === appMode) return
    localStorage.setItem(MODE_STORAGE_KEY, nextMode)
    setAppMode(nextMode)
    setTab('draw')
    setResult(null)
    setAnswerVisible(false)
    setRecorded(false)
    setPresentationOpen(false)
    setError('')
  }

  function handleLogout() {
    // 清除登录态
    localStorage.removeItem(TOKEN_STORAGE_KEY)
    localStorage.removeItem(USER_STORAGE_KEY)
    localStorage.removeItem(MODE_STORAGE_KEY)
    setUser(null)
    setAppMode('teacher')

    // 重置页面状态，避免切换账号后残留上一个账号的数据
    setTab('draw')
    setResult(null)
    setAnswerVisible(false)
    setPresentationOpen(false)
    setError('')
    setNotice('')
    setToast('')
    setLoading(false)
    setRecording(false)
    setRecorded(false)
    setRecords([])
    setStatsLoading(false)
    setStatsError('')
    setWrongRecords([])
    setWrongError('')
    setUploadOpen(false)
    setUploading(false)
    setImporting(false)
    setUploadError('')
    setUploadedName('')
    setUploadedQuestions([])
    setImportingStudents(false)
    setStudentImportError('')
    setStudentsOpen(false)
    setStudents([])
    setStudentsLoading(false)
    setStudentsError('')
    setTeacherStudentsOpen(false)
    setInviteCode('')
    setInviteError('')
    setBoundStudents([])
    setBoundError('')
    setBindTeacherOpen(false)
    setBindCode('')
    setBindError('')
    setImportTeacherOpen(false)
    setBoundTeachers([])
    setBoundTeachersError('')
    setSelectedImportTeacher(null)
    setImportSourcesOpen(false)
    setTeacherSources([])
    setTeacherSourcesError('')
    setSelectedSources([])
    setImportStudentOpen(false)
    setStudentFile(null)
    setUserMenuOpen(false)
  }

  const total = records.length
  const correct = records.filter((record) => record.is_correct).length
  const wrong = total - correct
  const accuracy = total > 0 ? Math.round((correct / total) * 100) : 0
  const accuracyTone = accuracy >= 80 ? 'emerald' : accuracy >= 60 ? 'indigo' : 'rose'
  const selectedQuestionCount = uploadedQuestions.filter((item) => item.selected).length
  const navigation = appMode === 'personal'
    ? [
        { key: 'draw', label: '个人复习' },
        { key: 'questions', label: '我的题库' },
        { key: 'wrong', label: '我的错题本' },
      ]
    : TABS
  const visibleWrongRecords = wrongRecords
    .filter((item) => item.question.toLowerCase().includes(wrongSearch.trim().toLowerCase()))
    .sort((a, b) => wrongSort === 'asc' ? a.wrong_count - b.wrong_count : b.wrong_count - a.wrong_count)

  if (!user) {
    return <AuthPage onAuth={handleAuth} />
  }

  return (
    <div className="relative min-h-screen bg-slate-50 text-slate-900">
      <div className="pointer-events-none fixed -left-24 top-16 h-72 w-72 rounded-full bg-sky-200/50 blur-3xl" />
      <div className="pointer-events-none fixed -right-24 top-40 h-80 w-80 rounded-full bg-violet-200/50 blur-3xl" />

      <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setIsSidebarOpen((open) => !open)}
              title={isSidebarOpen ? '收起侧边栏' : '展开侧边栏'}
              aria-label={isSidebarOpen ? '收起侧边栏' : '展开侧边栏'}
              className="rounded-xl border border-slate-200 bg-white p-2 text-slate-500 shadow-sm transition hover:bg-slate-50 hover:text-indigo-600"
            >
              <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5">
                <path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </button>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-violet-600 text-sm font-black text-white shadow-lg shadow-violet-300/50">
              FC
            </div>
            <div className="leading-tight">
              <p className="text-sm font-bold tracking-tight text-slate-900">课堂互动抽认卡</p>
              <p className="text-[11px] text-slate-400">Flashcard Classroom</p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 shadow-sm transition hover:bg-slate-50 sm:px-4 sm:text-sm"
            >
              上传文档
            </button>

            <div ref={userMenuRef} className="group relative border-l border-slate-200 pl-2 sm:pl-3">
              <button
                type="button"
                onClick={() => setUserMenuOpen((open) => !open)}
                aria-expanded={userMenuOpen}
                className="flex items-center gap-2 rounded-xl px-2 py-1.5 transition group-hover:bg-slate-50"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-50 text-sm font-bold text-indigo-600">
                  {user.username.slice(0, 1)}
                </span>
                <span className="hidden max-w-[100px] truncate text-sm font-medium text-slate-600 md:inline">
                  {user.username}
                </span>
                <span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-500">
                  {appMode === 'personal' ? '个人' : '教师'}
                </span>
                <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4 text-slate-400 transition group-hover:rotate-180">
                  <path d="m5 7.5 5 5 5-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>

              <div className={`absolute right-0 top-full z-50 w-52 pt-2 transition-all duration-200 ${userMenuOpen ? 'visible translate-y-0 opacity-100' : 'invisible translate-y-1 opacity-0'} group-hover:visible group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:visible group-focus-within:translate-y-0 group-focus-within:opacity-100`}>
                <div className="rounded-xl border border-slate-200/80 bg-white p-1.5 shadow-xl shadow-slate-200/70">
                  {appMode === 'teacher' && user.role === 'teacher' && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setUserMenuOpen(false)
                          handleOpenTeacherStudents()
                        }}
                        className="w-full rounded-lg px-3 py-2.5 text-left text-sm font-medium text-slate-600 transition hover:bg-indigo-50 hover:text-indigo-600"
                      >
                        我的学生
                      </button>
                      <button
                        type="button"
                        onClick={handleOpenStudentImport}
                        className="w-full rounded-lg px-3 py-2.5 text-left text-sm font-medium text-slate-600 transition hover:bg-indigo-50 hover:text-indigo-600"
                      >
                        导入学生
                      </button>
                    </>
                  )}
                  {appMode === 'personal' && user.role === 'student' && (
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false)
                        handleOpenBindTeacher()
                      }}
                      className="w-full rounded-lg px-3 py-2.5 text-left text-sm font-medium text-slate-600 transition hover:bg-indigo-50 hover:text-indigo-600"
                    >
                      绑定教师
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setUserMenuOpen(false)
                      handleModeChange(appMode === 'teacher' ? 'personal' : 'teacher')
                    }}
                    className="w-full rounded-lg px-3 py-2.5 text-left text-sm font-medium text-slate-600 transition hover:bg-indigo-50 hover:text-indigo-600"
                  >
                    {appMode === 'teacher' ? '切换到个人模式' : '切换到教师模式'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setUserMenuOpen(false)
                      handleLogout()
                    }}
                    className="w-full rounded-lg px-3 py-2.5 text-left text-sm font-medium text-rose-500 transition hover:bg-rose-50"
                  >
                    退出登录
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className={`relative mx-auto flex max-w-6xl flex-col px-4 py-8 transition-all duration-300 sm:px-6 md:flex-row ${isSidebarOpen ? 'gap-6' : 'gap-0'}`}>
        <aside className={`shrink-0 overflow-hidden transition-all duration-300 md:max-h-none ${isSidebarOpen ? 'max-h-96 w-full opacity-100 md:w-52' : 'max-h-0 w-full opacity-0 md:w-0'}`}>
          <nav className="flex gap-2 overflow-x-auto rounded-2xl border border-slate-200/80 bg-white p-2 shadow-sm md:flex-col md:overflow-visible">
            {navigation.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`whitespace-nowrap rounded-xl px-4 py-2.5 text-left text-sm font-medium transition md:w-full ${
                  tab === item.key
                    ? 'bg-indigo-50 font-semibold text-indigo-600'
                    : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

        </aside>

        <div className="min-w-0 flex-1">
        {tab === 'draw' ? (
          <>
            <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-indigo-500">
                  {appMode === 'personal' ? '个人复习' : '课堂提问'}
                </p>
                <h1 className="mt-1 text-lg font-semibold text-slate-500">
                  {appMode === 'personal' ? '开始今天的复习' : '今天，谁来回答？'}
                </h1>
              </div>
              {appMode === 'teacher' && (
                <div className="w-full sm:w-52">
                  <label htmlFor="draw-class-name" className="mb-1.5 block text-xs font-medium text-slate-500">
                    选择班级
                  </label>
                  <select
                    id="draw-class-name"
                    value={drawClassName}
                    onChange={(event) => setDrawClassName(event.target.value)}
                    disabled={studentClasses.length === 0}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-600 shadow-sm outline-none transition focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400"
                  >
                    {studentClasses.length === 0 ? (
                      <option value="">暂无班级</option>
                    ) : (
                      studentClasses.map((className) => (
                        <option key={className} value={className}>{className}</option>
                      ))
                    )}
                  </select>
                </div>
              )}
            </div>

            {error && (
              <div className="mb-6 rounded-xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-600">
                {error}
              </div>
            )}

            <section className="rounded-2xl border border-slate-200/80 bg-white p-8 shadow-sm sm:p-10">
              {result ? (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-500">
                      请回答
                    </span>
                    <div className="flex items-center gap-2">
                      {appMode === 'teacher' && (
                        <span className="inline-flex items-center gap-3 rounded-full bg-indigo-50 px-5 py-2.5 text-xl font-bold text-indigo-600 sm:text-2xl">
                          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-500 text-sm font-bold text-white">
                            {result.student.slice(0, 1)}
                          </span>
                          本次抽中 · {result.student}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => setPresentationOpen(true)}
                        title="全屏展示（Esc 退出）"
                        aria-label="全屏展示"
                        className="rounded-lg border border-slate-200 p-2 text-slate-400 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-600"
                      >
                        <svg viewBox="0 0 24 24" fill="none" className="h-4 w-4">
                          <path
                            d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m13-5v3a2 2 0 0 1-2 2h-3"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </button>
                    </div>
                  </div>

                  <p className="mt-10 text-3xl font-bold leading-snug tracking-tight text-slate-900 sm:text-4xl">
                    {result.question}
                  </p>

                  <div className="mt-8 h-32 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-5">
                    {answerVisible ? (
                      <>
                        <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">正确答案</p>
                        <p className="mt-2 whitespace-pre-wrap text-base leading-relaxed text-slate-800">
                          {result.answer || '暂无答案'}
                        </p>
                      </>
                    ) : (
                      <div className="flex h-full items-center justify-center text-sm text-slate-400">
                        点击「显示答案」查看正确答案
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="flex min-h-[320px] flex-col items-center justify-center text-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-2xl font-black text-slate-400">
                    ?
                  </div>
                  <p className="mt-4 text-lg font-semibold text-slate-700">还没有抽题</p>
                  <p className="mt-1 text-sm text-slate-400">
                    点击下方「{appMode === 'personal' ? '随机复习' : '随机抽题'}」开始
                  </p>
                </div>
              )}
            </section>

            <div className="mt-5 flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
              {appMode === 'personal' && (
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-slate-500">复习范围</span>
                  <select
                    value={personalDrawMode}
                    onChange={(event) => setPersonalDrawMode(event.target.value)}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-600 outline-none transition focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100"
                  >
                    <option value="all">全部题库</option>
                    <option value="wrong">仅错题</option>
                  </select>
                </div>
              )}
              <button
                type="button"
                onClick={handleDraw}
                disabled={loading || recording}
                className="rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loading ? '抽取中...' : appMode === 'personal' ? '随机复习' : '随机抽题'}
              </button>
              <button
                type="button"
                onClick={() => setAnswerVisible((visible) => !visible)}
                disabled={!result}
                className="rounded-xl border border-slate-200 bg-white px-6 py-3 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {answerVisible ? '收起答案' : '显示答案'}
              </button>
              <div className="flex flex-wrap gap-3 sm:ml-auto">
                <button
                  type="button"
                  onClick={() => handleRecord(true)}
                  disabled={!result || recording || recorded || loading}
                  className="rounded-xl bg-emerald-500 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  回答正确
                </button>
                <button
                  type="button"
                  onClick={() => handleRecord(false)}
                  disabled={!result || recording || recorded || loading}
                  className="rounded-xl bg-rose-500 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-rose-400 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  回答错误
                </button>
              </div>
            </div>
          </>
        ) : tab === 'stats' ? (
          <>
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-indigo-500">学情分析</p>
                <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">班级答题概览</h1>
                <p className="mt-2 max-w-xl text-sm text-slate-500">
                  汇总每位学生的作答结果，快速了解班级整体掌握情况。
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={period}
                  onChange={(event) => setPeriod(event.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-600 shadow-sm outline-none transition focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100"
                >
                  <option value="today">今天</option>
                  <option value="all">全部</option>
                </select>
                <button
                  type="button"
                  onClick={handleExportRecords}
                  disabled={exporting}
                  className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-600 shadow-sm transition hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {exporting ? '导出中...' : '导出 Excel'}
                </button>
                <button
                  type="button"
                  onClick={loadRecords}
                  disabled={statsLoading}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-600 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {statsLoading ? '刷新中...' : '刷新数据'}
                </button>
              </div>
            </div>

            {statsError && (
              <div className="mb-6 rounded-xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-600">
                {statsError}
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard label="总答题记录" value={total} />
              <StatCard label="答对次数" value={correct} tone="emerald" />
              <StatCard label="答错次数" value={wrong} tone="rose" />
              <StatCard label="整体正确率" value={accuracy} suffix="%" tone={accuracyTone} />
            </div>

            <div className="mt-6 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
                <p className="font-semibold text-slate-800">答题明细</p>
                <span className="text-xs text-slate-400">共 {total} 条记录</span>
              </div>

              {statsLoading ? (
                <div className="space-y-3 p-6">
                  {[0, 1, 2].map((item) => (
                    <div key={item} className="h-12 animate-pulse rounded-lg bg-slate-100" />
                  ))}
                </div>
              ) : records.length === 0 ? (
                <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-lg font-bold text-slate-400">
                    —
                  </div>
                  <p className="font-medium text-slate-700">
                    {period === 'today' ? '今天还没有答题记录' : '还没有答题记录'}
                  </p>
                  <p className="text-sm text-slate-400">去「抽题」页完成一次作答，这里就会显示学情数据。</p>
                  <button
                    type="button"
                    onClick={() => setTab('draw')}
                    className="mt-1 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-700"
                  >
                    去抽题
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-400">
                      <tr>
                        <th className="px-6 py-3 font-medium">学生</th>
                        <th className="px-6 py-3 font-medium">题目</th>
                        <th className="px-6 py-3 font-medium">结果</th>
                        <th className="px-6 py-3 font-medium">时间</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {records.map((record) => (
                        <tr key={record.id} className="transition hover:bg-slate-50/70">
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-3">
                              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-50 text-xs font-bold text-indigo-600">
                                {record.student.slice(0, 1)}
                              </span>
                              <span className="font-medium text-slate-800">{record.student}</span>
                            </div>
                          </td>
                          <td className="max-w-md px-6 py-4 text-slate-600">{record.question}</td>
                          <td className="px-6 py-4">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
                                record.is_correct
                                  ? 'bg-emerald-50 text-emerald-600'
                                  : 'bg-rose-50 text-rose-600'
                              }`}
                            >
                              {record.is_correct ? '答对' : '答错'}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-6 py-4 text-slate-400">
                            {formatTime(record.created_at)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        ) : tab === 'questions' ? (
          <>
            <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-indigo-500">内容管理</p>
                <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">我的题库</h1>
                <p className="mt-1 text-sm text-slate-400">共 {questionTotal} 道题目</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {appMode === 'personal' && user.role === 'student' && (
                  <button
                    type="button"
                    onClick={handleOpenImportTeacher}
                    className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-semibold text-indigo-600 transition hover:bg-indigo-100"
                  >
                    导入教师题库
                  </button>
                )}
                <select
                  value={questionTypeFilter}
                  onChange={(event) => {
                    setQuestionPage(1)
                    setQuestionTypeFilter(event.target.value)
                  }}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-600 outline-none"
                  aria-label="筛选卡片类型"
                >
                  <option value="">全部类型</option>
                  <option value="preview">预习</option>
                  <option value="review">复习</option>
                </select>
                <select
                  value={questionSourceFilter}
                  onChange={(event) => {
                    setQuestionPage(1)
                    setQuestionSourceFilter(event.target.value)
                  }}
                  className="max-w-48 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-600 outline-none"
                  aria-label="筛选来源课件"
                >
                  <option value="">全部来源课件</option>
                  {questionSources.map((source) => (
                    <option key={source} value={source}>{source}</option>
                  ))}
                </select>
                <input
                  type="search"
                  value={questionSearch}
                  onChange={(event) => setQuestionSearch(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      setQuestionPage(1)
                      loadQuestionBank(1, questionSearch)
                    }
                  }}
                  placeholder="搜索题目关键字..."
                  className="w-56 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none transition focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100"
                />
                <button
                  type="button"
                  onClick={() => {
                    setQuestionPage(1)
                    loadQuestionBank(1, questionSearch)
                  }}
                  className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-700"
                >
                  搜索
                </button>
              </div>
            </div>

            {questionLoading ? (
              <div className="flex justify-center rounded-2xl border border-slate-200/80 bg-white py-20 shadow-sm">
                <span className="h-8 w-8 animate-spin rounded-full border-2 border-indigo-100 border-t-indigo-500" />
              </div>
            ) : questionError ? (
              <div className="rounded-2xl border border-rose-100 bg-rose-50 p-6 text-sm text-rose-600">
                {questionError}
                <button type="button" onClick={() => loadQuestionBank()} className="ml-3 font-semibold underline">
                  重新加载
                </button>
              </div>
            ) : questionBank.length === 0 ? (
              <div className="rounded-2xl border border-slate-200/80 bg-white px-6 py-20 text-center shadow-sm">
                <p className="text-lg font-semibold text-slate-800">没有找到题目</p>
                <p className="mt-1 text-sm text-slate-400">可以上传文档生成题目，或更换搜索关键词。</p>
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[920px] table-fixed text-left text-sm">
                    <colgroup>
                      <col className="w-16" />
                      <col className="w-[32%]" />
                      <col className="w-[26%]" />
                      <col className="w-44" />
                      <col className="w-24" />
                      <col className="w-36" />
                    </colgroup>
                    <thead className="border-b border-slate-200 bg-slate-100 text-xs font-semibold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-5 py-3.5">序号</th>
                        <th className="px-5 py-3.5">题目内容</th>
                        <th className="px-5 py-3.5">正确答案</th>
                        <th className="px-5 py-3.5">来源课件</th>
                        <th className="px-5 py-3.5 text-center">类型</th>
                        <th className="px-5 py-3.5 text-center">操作</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {questionBank.map((item, index) => (
                        <tr key={item.id} className="align-top transition-colors odd:bg-white even:bg-slate-50/70 hover:bg-indigo-50/50">
                          <td className="px-5 py-4 text-slate-400">{(questionPage - 1) * questionPageSize + index + 1}</td>
                          <td className="whitespace-pre-wrap break-words px-5 py-4 font-medium leading-relaxed text-slate-800">
                            {item.question}
                          </td>
                          <td className="whitespace-pre-wrap break-words px-5 py-4 leading-relaxed text-slate-600">
                            {item.answer}
                          </td>
                          <td className="break-words px-5 py-4 text-xs leading-relaxed text-slate-500" title={item.source_file}>
                            {item.source_file || '—'}
                          </td>
                          <td className="px-5 py-4 text-center">
                            <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${item.type === 'preview' ? 'bg-sky-50 text-sky-600' : 'bg-violet-50 text-violet-600'}`}>
                              {item.type === 'preview' ? '预习' : '复习'}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-5 py-4 text-center">
                            <div className="flex items-center justify-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleEditQuestion(item)}
                                className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-600 transition hover:bg-indigo-100"
                              >
                                编辑
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteQuestion(item.id)}
                                disabled={deletingQuestionId === item.id}
                                className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {deletingQuestionId === item.id ? '删除中' : '删除'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-sm text-slate-500">
                  <div className="flex items-center gap-3">
                    <select
                      value={questionPageSize}
                      onChange={(event) => {
                        setQuestionPage(1)
                        setQuestionPageSize(Number(event.target.value))
                      }}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-600 outline-none"
                      aria-label="每页显示数量"
                    >
                      <option value={10}>每页 10 条</option>
                      <option value={20}>每页 20 条</option>
                    </select>
                    <span>第 {questionPage} 页，共 {Math.max(1, Math.ceil(questionTotal / questionPageSize))} 页</span>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setQuestionPage((page) => Math.max(1, page - 1))}
                      disabled={questionPage === 1}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      上一页
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuestionPage((page) => page + 1)}
                      disabled={questionPage * questionPageSize >= questionTotal}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      下一页
                    </button>
                  </div>
                </div>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-rose-500">个人复习</p>
                <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">我的错题本</h1>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="search"
                  value={wrongSearch}
                  onChange={(event) => setWrongSearch(event.target.value)}
                  placeholder="搜索题目..."
                  className="w-44 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none transition focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100"
                />
                <select
                  value={wrongSort}
                  onChange={(event) => setWrongSort(event.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-600 outline-none transition focus:border-indigo-300"
                >
                  <option value="desc">错误次数：多到少</option>
                  <option value="asc">错误次数：少到多</option>
                </select>
                <span className="rounded-full bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-600">
                  当前共计 {wrongRecords.length} 道错题
                </span>
              </div>
            </div>

            {wrongLoading ? (
              <div className="flex justify-center rounded-2xl border border-slate-200/80 bg-white py-20 shadow-sm">
                <span className="h-8 w-8 animate-spin rounded-full border-2 border-rose-100 border-t-rose-500" />
              </div>
            ) : wrongError ? (
              <div className="rounded-2xl border border-rose-100 bg-rose-50 p-6 text-sm text-rose-600">
                {wrongError}
                <button
                  type="button"
                  onClick={loadWrongRecords}
                  className="ml-3 font-semibold underline"
                >
                  重新加载
                </button>
              </div>
            ) : visibleWrongRecords.length === 0 ? (
              <div className="flex flex-col items-center rounded-2xl border border-slate-200/80 bg-white px-6 py-20 text-center shadow-sm">
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-2xl text-emerald-500">
                  ✓
                </div>
                <p className="mt-4 text-lg font-semibold text-slate-800">
                  {wrongRecords.length === 0 ? '暂无错题' : '没有匹配的错题'}
                </p>
                <p className="mt-1 text-sm text-slate-400">
                  {wrongRecords.length === 0
                    ? '在个人复习中答错的题目会自动出现在这里。'
                    : '请尝试更换搜索关键词。'}
                </p>
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] table-fixed text-left text-sm">
                    <colgroup>
                      <col className="w-[38%]" />
                      <col className="w-[34%]" />
                      <col className="w-28" />
                      <col className="w-32" />
                    </colgroup>
                    <thead className="border-b border-slate-200 bg-slate-100 text-xs font-semibold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-5 py-3.5">题目内容</th>
                        <th className="px-5 py-3.5">正确答案</th>
                        <th className="px-5 py-3.5 text-center">错误次数</th>
                        <th className="px-5 py-3.5 text-center">操作</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {visibleWrongRecords.map((record) => (
                        <tr
                          key={record.question_id}
                          className="align-top transition-colors odd:bg-white even:bg-slate-50/70 hover:bg-rose-50/60"
                        >
                          <td className="whitespace-pre-wrap break-words px-5 py-4 font-medium leading-relaxed text-slate-800">
                            {record.question}
                          </td>
                          <td className="whitespace-pre-wrap break-words px-5 py-4 leading-relaxed text-slate-600">
                            {record.answer}
                          </td>
                          <td className="px-5 py-4 text-center">
                            <span className="inline-flex min-w-8 items-center justify-center rounded-full bg-rose-100 px-2.5 py-1 text-sm font-bold text-rose-600">
                              {record.wrong_count}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-5 py-4 text-center">
                            <button
                              type="button"
                              onClick={() => handleMasterWrong(record.question_id)}
                              disabled={masteringId === record.question_id}
                              className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-600 transition hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {masteringId === record.question_id ? '处理中...' : '已掌握'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
        </div>
      </main>

      {presentationOpen && (
        <div className="fixed inset-0 z-[70] overflow-y-auto bg-slate-50 text-slate-900">
          <button
            type="button"
            onClick={() => setPresentationOpen(false)}
            className="fixed right-6 top-6 z-10 flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 shadow-sm transition hover:bg-slate-100"
          >
            <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4">
              <path d="m5 5 10 10M15 5 5 15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
            退出全屏
            <span className="rounded border border-slate-200 px-1.5 py-0.5 text-[10px] text-slate-400">Esc</span>
          </button>

          <div className="mx-auto flex min-h-full max-w-6xl flex-col justify-center px-8 py-20 sm:px-12">
            <p className="text-sm font-semibold uppercase tracking-[0.3em] text-indigo-500">课堂提问</p>

            {result && (
              <>
                <h2 className="mt-8 text-4xl font-bold leading-tight tracking-tight text-slate-900 sm:text-5xl">
                  {result.question}
                </h2>

                {appMode === 'teacher' && (
                  <div className="mt-10 flex items-center gap-4">
                    <span className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-sky-500 to-violet-600 text-xl font-bold text-white">
                      {result.student.slice(0, 1)}
                    </span>
                    <div>
                      <p className="text-sm text-slate-400">本次抽中</p>
                      <p className="mt-1 text-2xl font-bold text-slate-900">{result.student}</p>
                    </div>
                  </div>
                )}
              </>
            )}

            <div className="mt-10 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={handleDraw}
                disabled={loading || recording}
                className="rounded-xl bg-slate-900 px-6 py-3 text-base font-semibold text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? '抽取中...' : appMode === 'personal' ? '随机复习' : '随机抽题'}
              </button>
              <button
                type="button"
                onClick={() => setAnswerVisible((visible) => !visible)}
                disabled={!result}
                className="rounded-xl border border-indigo-200 bg-indigo-50 px-6 py-3 text-base font-semibold text-indigo-600 transition hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {answerVisible ? '收起答案' : '显示答案'}
              </button>
            </div>

            {result && (
              <div
                className={`mt-6 h-40 overflow-y-auto rounded-2xl border p-6 transition-colors ${
                  answerVisible
                    ? 'border-emerald-100 bg-emerald-50'
                    : 'border-dashed border-slate-200 bg-white'
                }`}
              >
                {answerVisible ? (
                  <>
                    <p className="text-sm font-semibold uppercase tracking-wider text-emerald-600">正确答案</p>
                    <p className="mt-3 whitespace-pre-wrap text-2xl leading-relaxed text-emerald-900 sm:text-3xl">
                      {result.answer || '暂无答案'}
                    </p>
                  </>
                ) : (
                  <div className="flex h-full items-center justify-center text-base text-slate-400">
                    点击「显示答案」查看正确答案
                  </div>
                )}
              </div>
            )}

            <div className="mt-6 grid max-w-2xl gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => handleRecord(true)}
                disabled={!result || recording || recorded || loading}
                className="rounded-xl bg-emerald-500 py-3.5 text-base font-bold text-white shadow-lg shadow-emerald-200 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
              >
                回答正确
              </button>
              <button
                type="button"
                onClick={() => handleRecord(false)}
                disabled={!result || recording || recorded || loading}
                className="rounded-xl bg-rose-500 py-3.5 text-base font-bold text-white shadow-lg shadow-rose-200 transition hover:bg-rose-400 disabled:cursor-not-allowed disabled:opacity-60"
              >
                回答错误
              </button>
            </div>
          </div>
        </div>
      )}

      {editingQuestion && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <h2 className="text-lg font-bold text-slate-900">编辑题目</h2>
              <button
                type="button"
                onClick={() => setEditingQuestion(null)}
                disabled={savingEdit}
                className="text-sm text-slate-400 transition hover:text-slate-600"
              >
                关闭
              </button>
            </div>
            <div className="space-y-4 px-6 py-5">
              <div>
                <label htmlFor="edit-question" className="mb-1.5 block text-sm font-medium text-slate-600">
                  题目内容
                </label>
                <textarea
                  id="edit-question"
                  rows={4}
                  value={editQuestionText}
                  onChange={(event) => setEditQuestionText(event.target.value)}
                  disabled={savingEdit}
                  className="w-full resize-y rounded-xl border border-slate-200 px-4 py-3 text-sm leading-relaxed text-slate-800 outline-none transition focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100"
                />
              </div>
              <div>
                <label htmlFor="edit-answer" className="mb-1.5 block text-sm font-medium text-slate-600">
                  正确答案
                </label>
                <textarea
                  id="edit-answer"
                  rows={4}
                  value={editAnswerText}
                  onChange={(event) => setEditAnswerText(event.target.value)}
                  disabled={savingEdit}
                  className="w-full resize-y rounded-xl border border-slate-200 px-4 py-3 text-sm leading-relaxed text-slate-800 outline-none transition focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100"
                />
              </div>
              {editError && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600">{editError}</p>}
            </div>
            <div className="flex justify-end gap-3 border-t border-slate-100 px-6 py-4">
              <button
                type="button"
                onClick={() => setEditingQuestion(null)}
                disabled={savingEdit}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleSaveQuestionEdit}
                disabled={savingEdit}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
              >
                {savingEdit ? '保存中...' : '保存修改'}
              </button>
            </div>
          </div>
        </div>
      )}

      {importTeacherOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
          onClick={() => setImportTeacherOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <p className="text-lg font-bold text-slate-900">导入教师题库</p>
                <p className="mt-0.5 text-xs text-slate-400">选择一位老师，把 TA 的题目复制到你的题库</p>
              </div>
              <button
                type="button"
                onClick={() => setImportTeacherOpen(false)}
                className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
              >
                关闭
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto px-6 py-4">
              {boundTeachersLoading ? (
                <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-400">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-500" />
                  教师列表加载中...
                </div>
              ) : boundTeachersError ? (
                <div className="py-6 text-center">
                  <p className="text-sm text-rose-500">{boundTeachersError}</p>
                  <button
                    type="button"
                    onClick={loadBoundTeachers}
                    className="mt-3 rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    重新加载
                  </button>
                </div>
              ) : boundTeachers.length === 0 ? (
                <div className="py-10 text-center">
                  <p className="text-sm text-slate-500">还没有绑定教师</p>
                  <p className="mt-1 text-xs text-slate-400">请先在侧边栏【绑定教师】中输入邀请码完成绑定</p>
                </div>
              ) : (
                <ul className="space-y-2">
                  {boundTeachers.map((teacher) => (
                    <li key={teacher.id}>
                      <button
                        type="button"
                        onClick={() => handleSelectImportTeacher(teacher)}
                        className="flex w-full items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-left transition hover:border-indigo-200 hover:bg-indigo-50/60"
                      >
                        <span className="truncate text-sm font-medium text-slate-700">{teacher.username}</span>
                        <span className="ml-3 shrink-0 text-xs font-semibold text-indigo-600">
                          选择题库
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {importSourcesOpen && selectedImportTeacher && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
          onClick={() => setImportSourcesOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <p className="text-lg font-bold text-slate-900">导入教师题库</p>
                <p className="mt-0.5 text-xs text-slate-400">
                  {selectedImportTeacher.username} 的题库分类
                </p>
              </div>
              <button
                type="button"
                onClick={() => setImportSourcesOpen(false)}
                className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
              >
                关闭
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto px-6 py-4">
              {teacherSourcesLoading ? (
                <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-400">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-500" />
                  分类加载中...
                </div>
              ) : teacherSourcesError ? (
                <div className="py-6 text-center">
                  <p className="text-sm text-rose-500">{teacherSourcesError}</p>
                  <button
                    type="button"
                    onClick={() => handleSelectImportTeacher(selectedImportTeacher)}
                    className="mt-3 rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    重新加载
                  </button>
                </div>
              ) : teacherSources.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-400">
                  该老师暂无带分类的题目
                </p>
              ) : (
                <ul className="space-y-2">
                  {teacherSources.map((source) => (
                    <li key={source}>
                      <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 px-4 py-3 transition hover:border-indigo-200 hover:bg-indigo-50/60">
                        <input
                          type="checkbox"
                          checked={selectedSources.includes(source)}
                          onChange={() => handleToggleSource(source)}
                          className="h-4 w-4 accent-indigo-600"
                        />
                        <span className="truncate text-sm font-medium text-slate-700">{source}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 px-6 py-4">
              <button
                type="button"
                onClick={handleToggleAllSources}
                disabled={teacherSourcesLoading || teacherSources.length === 0}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {selectedSources.length === teacherSources.length && teacherSources.length > 0
                  ? '取消全选'
                  : '全选'}
              </button>
              <span className="text-xs text-slate-400">
                已选 {selectedSources.length}/{teacherSources.length}
              </span>
              <div className="ml-auto flex gap-2">
                <button
                  type="button"
                  onClick={() => setImportSourcesOpen(false)}
                  disabled={importingQuestions}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={handleConfirmImport}
                  disabled={importingQuestions || selectedSources.length === 0}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {importingQuestions ? '导入中...' : '确认导入'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {teacherStudentsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
          onClick={() => setTeacherStudentsOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-white shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <p className="text-lg font-bold text-slate-900">我的学生</p>
                <p className="mt-0.5 text-xs text-slate-400">学生凭邀请码绑定后，会出现在下方名单中</p>
              </div>
              <button
                type="button"
                onClick={() => setTeacherStudentsOpen(false)}
                className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
              >
                关闭
              </button>
            </div>

            <div className="px-6 py-5">
              <p className="text-xs font-semibold text-slate-500">我的邀请码</p>
              <div className="mt-2 flex flex-wrap items-center gap-3 rounded-xl border border-indigo-100 bg-indigo-50/60 px-4 py-3">
                <p className="text-2xl font-black tracking-[0.35em] text-indigo-600">
                  {inviteLoading && !inviteCode ? '······' : inviteCode || '——'}
                </p>
                <div className="ml-auto flex gap-2">
                  <button
                    type="button"
                    onClick={handleCopyInviteCode}
                    disabled={!inviteCode || inviteLoading}
                    className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    复制
                  </button>
                  <button
                    type="button"
                    onClick={handleResetInviteCode}
                    disabled={inviteLoading}
                    className="rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-600 transition hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {inviteLoading ? '处理中...' : '重置'}
                  </button>
                </div>
              </div>
              <p className="mt-2 text-xs text-slate-400">重置后旧邀请码立即失效，请重新分享给学生。</p>
              {inviteError && <p className="mt-2 text-xs text-rose-500">{inviteError}</p>}
            </div>

            <div className="border-t border-slate-100 px-6 py-4">
              <p className="text-xs font-semibold text-slate-500">已绑定学生（{boundStudents.length}）</p>
              <div className="mt-3 max-h-64 overflow-y-auto">
                {boundLoading ? (
                  <div className="flex items-center justify-center gap-2 py-8 text-sm text-slate-400">
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-500" />
                    学生列表加载中...
                  </div>
                ) : boundError ? (
                  <div className="py-4 text-center">
                    <p className="text-sm text-rose-500">{boundError}</p>
                    <button
                      type="button"
                      onClick={loadBoundStudents}
                      className="mt-3 rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      重新加载
                    </button>
                  </div>
                ) : boundStudents.length === 0 ? (
                  <p className="py-8 text-center text-sm text-slate-400">
                    还没有学生绑定你，把邀请码分享给学生吧
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {boundStudents.map((student, index) => (
                      <li key={student.id} className="flex items-center gap-3 py-2.5">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-xs font-bold text-indigo-500">
                          {index + 1}
                        </span>
                        <span className="truncate text-sm font-medium text-slate-700">{student.username}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {bindTeacherOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
          onClick={() => setBindTeacherOpen(false)}
        >
          <form
            className="w-full max-w-sm rounded-2xl bg-white shadow-2xl"
            onSubmit={handleBindTeacher}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="border-b border-slate-100 px-6 py-4">
              <p className="text-lg font-bold text-slate-900">绑定教师</p>
              <p className="mt-0.5 text-xs text-slate-400">请输入老师提供的 6 位邀请码</p>
            </div>

            <div className="space-y-3 px-6 py-5">
              <input
                value={bindCode}
                onChange={(event) => setBindCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                inputMode="numeric"
                autoFocus
                maxLength={6}
                placeholder="000000"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-center text-xl font-bold tracking-[0.5em] text-slate-700 outline-none transition focus:border-indigo-300 focus:bg-white focus:ring-2 focus:ring-indigo-100"
              />
              {bindError && (
                <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600">{bindError}</p>
              )}
            </div>

            <div className="flex justify-end gap-3 border-t border-slate-100 px-6 py-4">
              <button
                type="button"
                onClick={() => setBindTeacherOpen(false)}
                disabled={binding}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={binding || bindCode.length !== 6}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {binding ? '绑定中...' : '确认绑定'}
              </button>
            </div>
          </form>
        </div>
      )}

      {importStudentOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
          onClick={() => setImportStudentOpen(false)}
        >
          <form
            className="w-full max-w-lg rounded-2xl bg-white shadow-2xl"
            onSubmit={handleCreateStudent}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="border-b border-slate-100 px-6 py-4">
              <p className="text-lg font-bold text-slate-900">导入学生</p>
              <p className="mt-0.5 text-xs text-slate-400">批量导入名单，或手动添加单个学生</p>
            </div>

            <div className="max-h-[60vh] space-y-5 overflow-y-auto px-6 py-5">
              <div>
                <label htmlFor="import-student-class" className="mb-1.5 block text-sm font-medium text-slate-600">
                  班级
                </label>
                <select
                  id="import-student-class"
                  value={studentClasses.includes(classNameInput) ? classNameInput : '__new__'}
                  onChange={(event) => {
                    const value = event.target.value
                    setClassNameInput(value === '__new__' ? '' : value)
                  }}
                  disabled={importingStudents}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-700 outline-none transition focus:border-indigo-300 focus:bg-white focus:ring-2 focus:ring-indigo-100 disabled:opacity-60"
                >
                  {studentClasses.map((className) => (
                    <option key={className} value={className}>{className}</option>
                  ))}
                  <option value="__new__">＋ 新建班级</option>
                </select>
                {!studentClasses.includes(classNameInput) && (
                  <input
                    value={classNameInput}
                    onChange={(event) => setClassNameInput(event.target.value)}
                    maxLength={100}
                    disabled={importingStudents}
                    placeholder="输入新班级名称，例如 高一1班（留空为默认班级）"
                    className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-700 outline-none transition focus:border-indigo-300 focus:bg-white focus:ring-2 focus:ring-indigo-100 disabled:opacity-60"
                  />
                )}
                <p className="mt-1 text-xs text-slate-400">可选择已有班级，也可以输入新班级名称</p>
              </div>

              <div>
                <p className="mb-1.5 text-sm font-medium text-slate-600">上传学生名单</p>
                <label
                  className={`flex items-center justify-center rounded-xl border border-dashed px-3 py-4 text-sm font-semibold transition ${
                    importingStudents
                      ? 'cursor-wait border-slate-200 bg-slate-50 text-slate-400'
                      : 'cursor-pointer border-indigo-200 text-indigo-600 hover:bg-indigo-50'
                  }`}
                >
                  <input
                    type="file"
                    accept=".xlsx,.txt"
                    className="hidden"
                    onChange={handleSelectStudentFile}
                    disabled={importingStudents}
                  />
                  {studentFile ? studentFile.name : '点击选择 Excel / TXT 文件'}
                </label>
                <p className="mt-1 text-xs text-slate-400">支持 .xlsx 或 .txt，导入到上方所选班级</p>
              </div>

              <div>
                <label htmlFor="import-student-name" className="mb-1.5 block text-sm font-medium text-slate-600">
                  手动添加单个学生
                </label>
                <input
                  id="import-student-name"
                  value={newStudentName}
                  onChange={(event) => setNewStudentName(event.target.value)}
                  maxLength={50}
                  disabled={creatingStudent}
                  placeholder="输入学生姓名"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-700 outline-none transition focus:border-indigo-300 focus:bg-white focus:ring-2 focus:ring-indigo-100 disabled:opacity-60"
                />
                <p className="mt-1 text-xs text-slate-400">该学生将保存到上方所选班级</p>
              </div>

              {(studentImportError || studentCreateError) && (
                <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600">
                  {studentImportError || studentCreateError}
                </p>
              )}
            </div>

            <div className="flex flex-wrap justify-end gap-3 border-t border-slate-100 px-6 py-4">
              <button
                type="button"
                onClick={() => setImportStudentOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 transition hover:bg-slate-50"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleStartImportStudents}
                disabled={!studentFile || importingStudents}
                className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-semibold text-indigo-600 transition hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {importingStudents ? '导入中...' : '开始导入'}
              </button>
              <button
                type="submit"
                disabled={!newStudentName.trim() || creatingStudent}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {creatingStudent ? '保存中...' : '保存'}
              </button>
            </div>
          </form>
        </div>
      )}

      {studentCreateOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
          onClick={() => setStudentCreateOpen(false)}
        >
          <form
            className="w-full max-w-sm rounded-2xl bg-white shadow-2xl"
            onSubmit={handleCreateStudent}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="border-b border-slate-100 px-6 py-4">
              <p className="text-lg font-bold text-slate-900">手动添加学生</p>
              <p className="mt-0.5 text-xs text-slate-400">将学生加入指定班级</p>
            </div>

            <div className="space-y-4 px-6 py-5">
              <div>
                <label htmlFor="new-student-name" className="mb-1.5 block text-sm font-medium text-slate-600">
                  学生姓名 <span className="text-rose-500">*</span>
                </label>
                <input
                  id="new-student-name"
                  value={newStudentName}
                  onChange={(event) => setNewStudentName(event.target.value)}
                  maxLength={50}
                  autoFocus
                  required
                  placeholder="请输入学生姓名"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-700 outline-none transition focus:border-indigo-300 focus:bg-white focus:ring-2 focus:ring-indigo-100"
                />
              </div>
              <div>
                <label htmlFor="new-student-class" className="mb-1.5 block text-sm font-medium text-slate-600">
                  所属班级
                </label>
                <input
                  id="new-student-class"
                  value={newStudentClassName}
                  onChange={(event) => setNewStudentClassName(event.target.value)}
                  maxLength={100}
                  placeholder="默认班级"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-700 outline-none transition focus:border-indigo-300 focus:bg-white focus:ring-2 focus:ring-indigo-100"
                />
              </div>
              {studentCreateError && (
                <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600">{studentCreateError}</p>
              )}
            </div>

            <div className="flex justify-end gap-3 border-t border-slate-100 px-6 py-4">
              <button
                type="button"
                onClick={() => setStudentCreateOpen(false)}
                disabled={creatingStudent}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={creatingStudent}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
              >
                {creatingStudent ? '添加中...' : '确认添加'}
              </button>
            </div>
          </form>
        </div>
      )}

      {studentsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
          onClick={() => setStudentsOpen(false)}
        >
          <div
            className="w-full max-w-xl rounded-2xl bg-white shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <p className="text-lg font-bold text-slate-900">已导入学生名单</p>
                <p className="mt-0.5 text-xs text-slate-400">当前显示 {students.length} 名学生</p>
              </div>
              <button
                type="button"
                onClick={() => setStudentsOpen(false)}
                className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
              >
                关闭
              </button>
            </div>

            <div className="px-6 py-4">
              <label htmlFor="student-class-filter" className="mb-1.5 block text-xs font-medium text-slate-500">
                班级筛选
              </label>
              <select
                id="student-class-filter"
                value={studentClassFilter}
                onChange={handleStudentClassChange}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700 outline-none transition focus:border-indigo-300 focus:bg-white focus:ring-2 focus:ring-indigo-100"
              >
                <option value="">全部班级</option>
                {studentClasses.map((className) => (
                  <option key={className} value={className}>{className}</option>
                ))}
              </select>
            </div>

            <div className="max-h-96 overflow-y-auto px-6 pb-4">
              {studentsLoading ? (
                <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-400">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-500" />
                  名单加载中...
                </div>
              ) : studentsError ? (
                <div className="py-6 text-center">
                  <p className="text-sm text-rose-500">{studentsError}</p>
                  <button
                    type="button"
                    onClick={() => loadStudents()}
                    className="mt-3 rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    重新加载
                  </button>
                </div>
              ) : students.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-400">
                  {studentClassFilter ? '该班级暂无学生' : '暂无学生名单，请先导入'}
                </p>
              ) : (
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs text-slate-400">
                      <th className="w-14 py-2.5 font-medium">序号</th>
                      <th className="py-2.5 font-medium">姓名</th>
                      <th className="py-2.5 font-medium">班级</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {students.map((student, index) => (
                      <tr key={student.id}>
                        <td className="py-3 text-slate-400">{index + 1}</td>
                        <td className="py-3 font-medium text-slate-700">{student.name}</td>
                        <td className="py-3 text-slate-500">{student.class_name || '默认班级'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {notice && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
          onClick={() => setNotice('')}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-xl font-bold text-amber-500">
              !
            </div>
            <p className="mt-4 text-lg font-bold text-slate-900">题库为空</p>
            <p className="mt-2 text-sm text-slate-500">{notice}</p>
            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={() => setNotice('')}
                className="flex-1 rounded-xl border border-slate-200 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50"
              >
                知道了
              </button>
              <button
                type="button"
                onClick={() => {
                  setNotice('')
                  setUploadOpen(true)
                }}
                className="flex-1 rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-700"
              >
                去上传题目
              </button>
            </div>
          </div>
        </div>
      )}

      {uploadOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
          onClick={() => {
            // AI 生成期间禁止点击遮罩关闭，避免用户误以为卡死或中断操作
            if (!uploading) setUploadOpen(false)
          }}
        >
          <div
            className="relative w-full max-w-5xl rounded-2xl bg-white shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <p className="text-lg font-bold text-slate-900">导入文档</p>
                <p className="mt-0.5 text-xs text-slate-400">
                  支持 .docx / .pptx / .xlsx，AI 将根据文档内容生成问答题
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUploadOpen(false)}
                className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
              >
                关闭
              </button>
            </div>

            <div className="px-6 py-5">
              <div className="mb-3">
                <label htmlFor="source-name" className="mb-1.5 block text-sm font-medium text-slate-600">
                  课件/资料名称
                </label>
                <input
                  id="source-name"
                  type="text"
                  value={sourceName}
                  onChange={(event) => setSourceName(event.target.value)}
                  placeholder="不填写则默认使用文件名"
                  disabled={uploading || importing}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 outline-none transition focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100 disabled:bg-slate-50"
                />
              </div>

              <div className="mb-3 flex items-center justify-between gap-3">
                <label htmlFor="question-count" className="text-sm font-medium text-slate-600">
                  生成题目数量
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="question-count"
                    type="number"
                    min="1"
                    max="20"
                    value={questionCount}
                    onChange={(event) => setQuestionCount(event.target.value)}
                    onBlur={() =>
                      setQuestionCount(Math.min(20, Math.max(1, Number(questionCount) || 5)))
                    }
                    disabled={uploading || importing}
                    className="w-20 rounded-lg border border-slate-200 px-3 py-1.5 text-center text-sm font-semibold text-slate-700 outline-none transition focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100 disabled:cursor-not-allowed disabled:bg-slate-50"
                  />
                  <span className="text-xs text-slate-400">1 - 20 道</span>
                </div>
              </div>

              <div className="mb-4">
                <span className="text-sm font-medium text-slate-600">卡片类型</span>
                <div className="mt-2 grid grid-cols-2 gap-3">
                  {[
                    { value: 'preview', label: '预习卡片', desc: '趣味、生活化' },
                    { value: 'review', label: '复习卡片', desc: '重点、难点' },
                  ].map((option) => (
                    <label
                      key={option.value}
                      className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 transition ${
                        cardType === option.value
                          ? 'border-indigo-400 bg-indigo-50/60 ring-2 ring-indigo-100'
                          : 'border-slate-200 hover:border-slate-300'
                      } ${uploading || importing ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
                    >
                      <input
                        type="radio"
                        name="card-type"
                        value={option.value}
                        checked={cardType === option.value}
                        onChange={() => setCardType(option.value)}
                        disabled={uploading || importing}
                        className="h-4 w-4 shrink-0 accent-indigo-500"
                      />
                      <span>
                        <span className="block text-sm font-semibold text-slate-700">{option.label}</span>
                        <span className="block text-xs text-slate-400">{option.desc}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              {!uploadedName && (
                <label
                  className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-8 text-center transition ${
                    uploading
                      ? 'cursor-wait border-slate-200 bg-slate-50'
                      : 'border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40'
                  }`}
                >
                  <input
                    type="file"
                    accept=".docx,.pptx,.xlsx"
                    className="hidden"
                    onChange={handleUpload}
                    disabled={uploading || importing}
                  />
                  <span className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                    {uploading && (
                      <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-500" />
                    )}
                    {uploading ? '正在解析并生成题目...' : '点击选择文件'}
                  </span>
                  <span className="mt-1 text-xs text-slate-400">Word / PowerPoint / Excel</span>
                </label>
              )}

              {uploadError && (
                <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600">
                  {uploadError}
                </p>
              )}

              {uploadedName && !uploadError && (
                <p className="mt-3 text-xs text-slate-400">
                  已解析：
                  <span className="font-medium text-slate-600">{uploadedName}</span>
                  <span className="mx-1">·</span>
                  生成 {uploadedQuestions.length} 道题目
                </p>
              )}

              {uploadedQuestions.length > 0 && !uploadError && (
                <>
                  <div className="mt-4 flex items-center justify-between gap-3">
                    <p className="text-sm font-semibold text-slate-700">
                      提取出的题目
                      <span className="ml-2 text-xs font-normal text-slate-400">
                        已选 {selectedQuestionCount} / {uploadedQuestions.length} 道
                      </span>
                    </p>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={resetUpload}
                        disabled={importing}
                        className="whitespace-nowrap rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        重新上传
                      </button>
                      <button
                        type="button"
                        onClick={handleImport}
                        disabled={importing || selectedQuestionCount === 0}
                        className="whitespace-nowrap rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {importing ? '保存中...' : '保存选中题目'}
                      </button>
                    </div>
                  </div>

                  <div className="mt-3 max-h-80 overflow-auto rounded-xl border border-slate-200">
                    <table className="w-full table-fixed text-left text-sm">
                      <colgroup>
                        <col className="w-10" />
                        <col className="w-8" />
                        <col className="w-[40%]" />
                        <col />
                        <col className="w-20" />
                      </colgroup>
                      <thead className="sticky top-0 bg-slate-50 text-xs uppercase tracking-wider text-slate-400">
                        <tr>
                          <th className="px-3 py-3 font-medium">选择</th>
                          <th className="px-2 py-3 font-medium">#</th>
                          <th className="px-3 py-3 font-medium">题目</th>
                          <th className="px-3 py-3 font-medium">答案</th>
                          <th className="px-3 py-3 text-center font-medium">操作</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {uploadedQuestions.map((item, index) => (
                          <tr
                            key={index}
                            className={`align-top transition hover:bg-slate-50/70 ${item.selected ? '' : 'opacity-50'}`}
                          >
                            <td className="px-3 py-3">
                              <input
                                type="checkbox"
                                checked={item.selected}
                                onChange={() => updateUploadedQuestion(index, 'selected', !item.selected)}
                                disabled={importing}
                                className="h-4 w-4 accent-indigo-500"
                                aria-label={`选择第 ${index + 1} 题`}
                              />
                            </td>
                            <td className="px-2 py-3 text-slate-400">{index + 1}</td>
                            <td className="px-3 py-3">
                              <AutoGrowTextarea
                                value={item.question}
                                title={item.question}
                                onChange={(event) => updateUploadedQuestion(index, 'question', event.target.value)}
                                disabled={importing}
                                className="block w-full min-w-0 whitespace-pre-wrap break-words rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium leading-relaxed text-slate-700 outline-none transition focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100 disabled:bg-slate-50"
                              />
                            </td>
                            <td className="px-3 py-3">
                              <AutoGrowTextarea
                                value={item.answer}
                                title={item.answer}
                                onChange={(event) => updateUploadedQuestion(index, 'answer', event.target.value)}
                                disabled={importing}
                                className="block w-full min-w-0 whitespace-pre-wrap break-words rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm leading-relaxed text-slate-600 outline-none transition focus:border-indigo-300 focus:ring-2 focus:ring-indigo-100 disabled:bg-slate-50"
                              />
                            </td>
                            <td className="whitespace-nowrap px-3 py-3 text-center">
                              <button
                                type="button"
                                onClick={() => removeUploadedQuestion(index)}
                                disabled={importing}
                                className="whitespace-nowrap text-xs font-semibold text-rose-500 transition hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                删除
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>

            {uploading && (
              <div
                role="status"
                className="absolute inset-0 z-10 flex flex-col items-center justify-center rounded-2xl bg-white/90 px-6 text-center backdrop-blur-sm"
              >
                <span className="h-14 w-14 animate-spin rounded-full border-4 border-indigo-100 border-t-indigo-500" />
                <p className="mt-6 text-lg font-bold text-slate-800">
                  {uploadProgress < 40 ? '正在解析文档...' : 'AI 正在疯狂思考中...'}
                </p>

                <div className="mt-6 w-full max-w-sm">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="text-slate-500">{uploadStage}</span>
                    <span className="shrink-0 font-semibold text-indigo-500">{uploadProgress}%</span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-sky-500 to-indigo-500 transition-all duration-500"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>

                <p className="mt-4 text-xs text-slate-400">文档较长时可能需要几十秒，请不要关闭窗口</p>
              </div>
            )}
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed left-1/2 top-20 z-[90] -translate-x-1/2 rounded-full bg-emerald-500 px-6 py-3 text-sm font-bold text-white shadow-xl shadow-emerald-300/60">
          {toast}
        </div>
      )}
    </div>
  )
}

export default App
