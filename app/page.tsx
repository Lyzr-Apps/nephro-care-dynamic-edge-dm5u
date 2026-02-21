'use client'

import React, { useState, useEffect, useRef, useCallback } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import { uploadAndTrainDocument, getDocuments, deleteDocuments, type RAGDocument } from '@/lib/ragKnowledgeBase'
import { copyToClipboard } from '@/lib/clipboard'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Skeleton } from '@/components/ui/skeleton'
import { Separator } from '@/components/ui/separator'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import {
  FiSend, FiCopy, FiCheck, FiChevronDown, FiChevronUp,
  FiMenu, FiX, FiSearch, FiUpload, FiTrash2, FiFile,
  FiClock, FiAlertCircle, FiRefreshCw, FiZap,
  FiHeart, FiEdit3, FiMessageSquare
} from 'react-icons/fi'

// ────── Constants ──────
const AGENT_ID = '69990adde1522e8a48d1d483'
const RAG_ID = '69990ab2e12ce168202f6bed'
const HISTORY_STORAGE_KEY = 'nephrocare-content-history'

const CONTENT_TYPES = [
  'Meta Ad', 'TikTok Script', 'VSL', 'Email',
  'Sales Page', 'Educational Post', 'Retargeting Ad'
] as const

type ContentType = typeof CONTENT_TYPES[number]

// ────── Interfaces ──────
interface ParsedContent {
  audience_insight: string
  content_outline: string
  final_script: string
  optimization_suggestions: string
  content_type: string
  platform_notes: string
}

interface ChatMessage {
  id: string
  role: 'user' | 'assistant' | 'error'
  content: string
  parsedContent?: ParsedContent | null
  timestamp: number
  contentType?: string
}

interface HistoryItem {
  id: string
  contentType: string
  userMessage: string
  agentResponse: ParsedContent
  timestamp: number
  sessionId: string
}

// ────── Helpers ──────
function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 9)
}

function parseAgentResponse(result: any): ParsedContent | null {
  try {
    let data = result?.response?.result
    if (!data) return null

    if (typeof data === 'string') {
      try { data = JSON.parse(data) } catch { return null }
    }

    if (data?.result && typeof data.result === 'object') {
      data = data.result
    }

    return {
      audience_insight: data?.audience_insight || data?.audienceInsight || '',
      content_outline: data?.content_outline || data?.contentOutline || '',
      final_script: data?.final_script || data?.finalScript || '',
      optimization_suggestions: data?.optimization_suggestions || data?.optimizationSuggestions || '',
      content_type: data?.content_type || data?.contentType || '',
      platform_notes: data?.platform_notes || data?.platformNotes || '',
    }
  } catch {
    return null
  }
}

function formatTimestamp(ts: number): string {
  const d = new Date(ts)
  const now = new Date()
  const diffMs = now.getTime() - d.getTime()
  const diffMins = Math.floor(diffMs / 60000)
  if (diffMins < 1) return 'Just now'
  if (diffMins < 60) return `${diffMins}m ago`
  const diffHrs = Math.floor(diffMins / 60)
  if (diffHrs < 24) return `${diffHrs}h ago`
  const diffDays = Math.floor(diffHrs / 24)
  if (diffDays < 7) return `${diffDays}d ago`
  return d.toLocaleDateString()
}

function truncate(str: string, len: number): string {
  if (!str) return ''
  return str.length > len ? str.slice(0, len) + '...' : str
}

// ────── Markdown Renderer ──────
function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-semibold">{part}</strong>
    ) : (
      part
    )
  )
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-1.5">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### '))
          return <h4 key={i} className="font-semibold text-sm mt-3 mb-1">{line.slice(4)}</h4>
        if (line.startsWith('## '))
          return <h3 key={i} className="font-semibold text-base mt-3 mb-1">{line.slice(3)}</h3>
        if (line.startsWith('# '))
          return <h2 key={i} className="font-bold text-lg mt-4 mb-2">{line.slice(2)}</h2>
        if (line.startsWith('- ') || line.startsWith('* '))
          return <li key={i} className="ml-4 list-disc text-sm leading-relaxed">{formatInline(line.slice(2))}</li>
        if (/^\d+\.\s/.test(line))
          return <li key={i} className="ml-4 list-decimal text-sm leading-relaxed">{formatInline(line.replace(/^\d+\.\s/, ''))}</li>
        if (!line.trim()) return <div key={i} className="h-1" />
        return <p key={i} className="text-sm leading-relaxed">{formatInline(line)}</p>
      })}
    </div>
  )
}

// ────── Sample Data ──────
const SAMPLE_MESSAGES: ChatMessage[] = [
  {
    id: 'sample-user-1',
    role: 'user',
    content: 'Write a Meta Ad for Filipino moms worried about kidney health',
    timestamp: Date.now() - 300000,
    contentType: 'Meta Ad',
  },
  {
    id: 'sample-assistant-1',
    role: 'assistant',
    content: '',
    timestamp: Date.now() - 295000,
    contentType: 'Meta Ad',
    parsedContent: {
      audience_insight: 'Filipino mothers aged 30-55 are increasingly health-conscious and concerned about family kidney health. They respond to emotional appeals centered around family protection and longevity. Key triggers include fear of dialysis costs, desire to see grandchildren grow up, and cultural values of family caregiving.',
      content_outline: '## Ad Structure\n\n1. **Hook** - Emotional question about family health\n2. **Problem** - Rising kidney disease statistics in the Philippines\n3. **Agitation** - Cost of dialysis and emotional toll on families\n4. **Solution** - NephroCare kidney support supplements\n5. **Social Proof** - Testimonials from Filipino moms\n6. **CTA** - Limited-time family wellness bundle',
      final_script: "**Headline:** Are You Protecting Your Family's Kidneys?\n\n**Primary Text:**\nMga mommy, did you know that kidney disease affects 1 in 7 Filipinos?\n\nAs mothers, we do everything to protect our families. But are we doing enough for their kidney health?\n\nNephroCare is formulated with clinically-studied ingredients that support healthy kidney function:\n- Astragalus Root Extract\n- Alpha Lipoic Acid\n- Vitamin B6 & B12\n\nJoin 10,000+ Filipino families who trust NephroCare for their kidney wellness journey.\n\n**CTA:** Order Now - Get 20% Off Your First Family Bundle\n\n**Description:** Clinically-formulated kidney support. Made for Filipino families who care.",
      optimization_suggestions: '### Hook Strength: 8/10\nThe question format creates immediate engagement. Consider A/B testing with a statistic-led hook.\n\n### CTA Recommendations:\n- Add urgency: "Limited stocks available"\n- Test "Shop Now" vs "Order Now" vs "Protect Your Family Today"\n- Include free shipping threshold\n\n### Visual Suggestions:\n- Use warm family imagery (lola with apo)\n- Show product with Filipino kitchen background\n- Include trust badges (FDA, GMP certified)',
      content_type: 'Meta Ad',
      platform_notes: '**Meta Ad Specs:**\n- Primary Text: Keep under 125 characters for mobile\n- Headline: Max 40 characters\n- Use 1:1 or 4:5 aspect ratio images\n- Target interests: Health & Wellness, Parenting, Filipino Community\n- Exclude audiences who already purchased\n- Recommended budget: PHP 500-1000/day for testing phase',
    },
  },
  {
    id: 'sample-user-2',
    role: 'user',
    content: 'Create a TikTok script promoting NephroCare supplements',
    timestamp: Date.now() - 200000,
    contentType: 'TikTok Script',
  },
  {
    id: 'sample-assistant-2',
    role: 'assistant',
    content: '',
    timestamp: Date.now() - 195000,
    contentType: 'TikTok Script',
    parsedContent: {
      audience_insight: 'TikTok users aged 18-35 in the Philippines consume health content through relatable, authentic storytelling. They trust peer recommendations over brand messaging. The #HealthTok and #PinoyHealth communities are highly active with 2B+ views combined.',
      content_outline: '## TikTok Script Flow\n\n1. **Hook (0-3s)** - Pattern interrupt with shocking stat\n2. **Story (3-15s)** - Personal kidney health journey\n3. **Product Intro (15-25s)** - NephroCare reveal\n4. **Benefits (25-40s)** - Quick benefit highlights\n5. **CTA (40-45s)** - Link in bio directive',
      final_script: '**[HOOK - 0-3s]**\nPOV: Your doctor just told you your kidneys need help...\n\n**[STORY - 3-15s]**\n"I used to think kidney problems only happened to old people. Then my creatinine levels came back high at 27. That was my wake-up call."\n\n**[PRODUCT - 15-25s]**\n"That is when I found NephroCare. It has Astragalus and Alpha Lipoic Acid - ingredients backed by actual research."\n\n**[BENEFITS - 25-40s]**\n"After 3 months:\n- My energy is back\n- My levels improved\n- I actually feel like myself again"\n\n**[CTA - 40-45s]**\n"Link in my bio if you want to try it. Your kidneys will thank you."',
      optimization_suggestions: '### Hook Strength: 9/10\nPOV format performs exceptionally well on TikTok. The medical angle creates immediate curiosity.\n\n### Improvements:\n- Film in natural lighting (bathroom mirror or kitchen)\n- Use trending audio underneath (soft, emotional)\n- Add text overlays for accessibility\n- Post between 6-9 PM PHT for maximum reach',
      content_type: 'TikTok Script',
      platform_notes: '**TikTok Specs:**\n- Duration: 45-60 seconds optimal\n- Aspect ratio: 9:16 vertical\n- Add captions/subtitles (85% watch without sound)\n- Use 3-5 hashtags: #KidneyHealth #NephroCare #HealthTok #PinoyHealth #WellnessJourney\n- Post frequency: 3-5x per week for algorithm favor',
    },
  },
]

const SAMPLE_HISTORY: HistoryItem[] = [
  {
    id: 'hist-1',
    contentType: 'Meta Ad',
    userMessage: 'Write a Meta Ad for Filipino moms worried about kidney health',
    agentResponse: SAMPLE_MESSAGES[1].parsedContent!,
    timestamp: Date.now() - 300000,
    sessionId: 'sample-session',
  },
  {
    id: 'hist-2',
    contentType: 'TikTok Script',
    userMessage: 'Create a TikTok script promoting NephroCare supplements',
    agentResponse: SAMPLE_MESSAGES[3].parsedContent!,
    timestamp: Date.now() - 200000,
    sessionId: 'sample-session',
  },
]

const SUGGESTED_PROMPTS = [
  { text: 'Write a Meta Ad for Filipino moms worried about kidney health', type: 'Meta Ad' },
  { text: 'Create a TikTok script promoting NephroCare supplements', type: 'TikTok Script' },
  { text: 'Draft an email campaign for NephroCare product launch', type: 'Email' },
  { text: 'Write a VSL script highlighting NephroCare benefits', type: 'VSL' },
]

// ────── ErrorBoundary ──────
class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: '' }
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error: error.message }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
          <div className="text-center p-8 max-w-md">
            <h2 className="text-xl font-semibold mb-2">Something went wrong</h2>
            <p className="text-muted-foreground mb-4 text-sm">{this.state.error}</p>
            <button
              onClick={() => this.setState({ hasError: false, error: '' })}
              className="px-4 py-2 bg-primary text-primary-foreground rounded-md text-sm"
            >
              Try again
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// ────── Collapsible Section Component ──────
function CollapsibleSection({
  title,
  content,
  defaultOpen = false,
  icon,
}: {
  title: string
  content: string
  defaultOpen?: boolean
  icon?: React.ReactNode
}) {
  const [isOpen, setIsOpen] = useState(defaultOpen)
  const [copied, setCopied] = useState(false)

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation()
    const success = await copyToClipboard(content)
    if (success) {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  if (!content) return null

  return (
    <div className="border border-border rounded-[0.875rem] overflow-hidden">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center justify-between px-4 py-3 bg-secondary/50 hover:bg-secondary/80 transition-colors"
      >
        <div className="flex items-center gap-2">
          {icon}
          <span className="font-medium text-sm tracking-tight">{title}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={handleCopy}
            className="p-1.5 rounded-md hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
            title="Copy section"
          >
            {copied ? <FiCheck className="w-3.5 h-3.5 text-green-600" /> : <FiCopy className="w-3.5 h-3.5" />}
          </button>
          {isOpen ? <FiChevronUp className="w-4 h-4 text-muted-foreground" /> : <FiChevronDown className="w-4 h-4 text-muted-foreground" />}
        </div>
      </button>
      {isOpen && (
        <div className="px-4 py-3 bg-card/50">
          {renderMarkdown(content)}
        </div>
      )}
    </div>
  )
}

// ────── Agent Response Card ──────
function AgentResponseCard({ parsed }: { parsed: ParsedContent }) {
  const [allCopied, setAllCopied] = useState(false)

  const handleCopyAll = async () => {
    const allContent = [
      parsed.audience_insight ? `AUDIENCE INSIGHT:\n${parsed.audience_insight}` : '',
      parsed.content_outline ? `\nCONTENT OUTLINE:\n${parsed.content_outline}` : '',
      parsed.final_script ? `\nFINAL SCRIPT:\n${parsed.final_script}` : '',
      parsed.optimization_suggestions ? `\nOPTIMIZATION SUGGESTIONS:\n${parsed.optimization_suggestions}` : '',
      parsed.platform_notes ? `\nPLATFORM NOTES:\n${parsed.platform_notes}` : '',
    ].filter(Boolean).join('\n')

    const success = await copyToClipboard(allContent)
    if (success) {
      setAllCopied(true)
      setTimeout(() => setAllCopied(false), 2000)
    }
  }

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          {parsed.content_type && (
            <Badge variant="default" className="text-xs">{parsed.content_type}</Badge>
          )}
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={handleCopyAll}
          className="h-7 text-xs gap-1.5"
        >
          {allCopied ? <FiCheck className="w-3 h-3 text-green-600" /> : <FiCopy className="w-3 h-3" />}
          {allCopied ? 'Copied!' : 'Copy All'}
        </Button>
      </div>

      <CollapsibleSection
        title="Audience Insight"
        content={parsed.audience_insight}
        defaultOpen={true}
        icon={<FiHeart className="w-4 h-4 text-primary" />}
      />
      <CollapsibleSection
        title="Content Outline"
        content={parsed.content_outline}
        icon={<FiEdit3 className="w-4 h-4 text-primary" />}
      />
      <CollapsibleSection
        title="Final Script"
        content={parsed.final_script}
        defaultOpen={true}
        icon={<FiMessageSquare className="w-4 h-4 text-primary" />}
      />
      <CollapsibleSection
        title="Optimization Suggestions"
        content={parsed.optimization_suggestions}
        icon={<FiZap className="w-4 h-4 text-primary" />}
      />
      <CollapsibleSection
        title="Platform Notes"
        content={parsed.platform_notes}
        icon={<FiAlertCircle className="w-4 h-4 text-primary" />}
      />
    </div>
  )
}

// ────── Loading Skeleton ──────
function LoadingSkeleton() {
  return (
    <div className="space-y-3 max-w-[85%]">
      <div className="flex items-center gap-2 mb-2">
        <Skeleton className="h-5 w-20 rounded-full" />
      </div>
      <div className="border border-border rounded-[0.875rem] overflow-hidden">
        <div className="px-4 py-3 bg-secondary/50">
          <Skeleton className="h-4 w-32" />
        </div>
        <div className="px-4 py-3 space-y-2">
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-4/5" />
          <Skeleton className="h-3 w-3/5" />
        </div>
      </div>
      <div className="border border-border rounded-[0.875rem] overflow-hidden">
        <div className="px-4 py-3 bg-secondary/50">
          <Skeleton className="h-4 w-28" />
        </div>
      </div>
      <div className="border border-border rounded-[0.875rem] overflow-hidden">
        <div className="px-4 py-3 bg-secondary/50">
          <Skeleton className="h-4 w-24" />
        </div>
        <div className="px-4 py-3 space-y-2">
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-5/6" />
          <Skeleton className="h-3 w-4/6" />
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-2/3" />
        </div>
      </div>
    </div>
  )
}

// ────── Knowledge Base Panel ──────
function KnowledgeBasePanel() {
  const [documents, setDocuments] = useState<RAGDocument[]>([])
  const [kbLoading, setKbLoading] = useState(false)
  const [kbError, setKbError] = useState('')
  const [uploadStatus, setUploadStatus] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)

  const fetchDocs = useCallback(async () => {
    setKbLoading(true)
    setKbError('')
    const result = await getDocuments(RAG_ID)
    if (result.success && Array.isArray(result.documents)) {
      setDocuments(result.documents)
    } else {
      setKbError(result.error || 'Failed to load documents')
    }
    setKbLoading(false)
  }, [])

  useEffect(() => {
    fetchDocs()
  }, [fetchDocs])

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setKbLoading(true)
    setUploadStatus('')
    const result = await uploadAndTrainDocument(RAG_ID, file)
    if (result.success) {
      setUploadStatus('Document uploaded successfully!')
      await fetchDocs()
    } else {
      setUploadStatus(result.error || 'Upload failed')
    }
    setKbLoading(false)
    if (fileInputRef.current) fileInputRef.current.value = ''
    setTimeout(() => setUploadStatus(''), 4000)
  }

  const handleDelete = async (fileName: string) => {
    setKbLoading(true)
    const result = await deleteDocuments(RAG_ID, [fileName])
    if (result.success) {
      await fetchDocs()
    }
    setKbLoading(false)
  }

  return (
    <div className="p-3 space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold tracking-tight text-foreground uppercase">Knowledge Base</h3>
        <Button
          variant="ghost"
          size="sm"
          onClick={fetchDocs}
          disabled={kbLoading}
          className="h-6 w-6 p-0"
        >
          <FiRefreshCw className={`w-3 h-3 ${kbLoading ? 'animate-spin' : ''}`} />
        </Button>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.docx,.txt"
        onChange={handleUpload}
        className="hidden"
      />
      <Button
        variant="outline"
        size="sm"
        onClick={() => fileInputRef.current?.click()}
        disabled={kbLoading}
        className="w-full h-8 text-xs gap-1.5"
      >
        <FiUpload className="w-3 h-3" />
        Upload Document
      </Button>

      {uploadStatus && (
        <p className={`text-xs px-2 py-1 rounded-md ${uploadStatus.includes('success') ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
          {uploadStatus}
        </p>
      )}

      {kbError && (
        <p className="text-xs text-destructive px-2">{kbError}</p>
      )}

      {documents.length > 0 && (
        <div className="space-y-1">
          {documents.map((doc, idx) => (
            <div key={doc.id || idx} className="flex items-center justify-between px-2 py-1.5 rounded-md bg-muted/50 group">
              <div className="flex items-center gap-1.5 min-w-0">
                <FiFile className="w-3 h-3 text-muted-foreground flex-shrink-0" />
                <span className="text-xs truncate">{doc.fileName}</span>
              </div>
              <button
                onClick={() => handleDelete(doc.fileName)}
                className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-all"
              >
                <FiTrash2 className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {documents.length === 0 && !kbLoading && !kbError && (
        <p className="text-xs text-muted-foreground text-center py-2">No documents yet</p>
      )}
    </div>
  )
}

// ────── Main Page ──────
export default function Page() {
  // ── State ──
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [inputValue, setInputValue] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [selectedContentType, setSelectedContentType] = useState<ContentType>('Meta Ad')
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [history, setHistory] = useState<HistoryItem[]>([])
  const [historySearch, setHistorySearch] = useState('')
  const [sessionId, setSessionId] = useState('')
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)
  const [sampleDataOn, setSampleDataOn] = useState(false)

  const chatEndRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  // ── Initialize session & load history ──
  useEffect(() => {
    setSessionId(Date.now().toString(36) + Math.random().toString(36).slice(2))
  }, [])

  useEffect(() => {
    try {
      const stored = localStorage.getItem(HISTORY_STORAGE_KEY)
      if (stored) {
        const parsed = JSON.parse(stored)
        if (Array.isArray(parsed)) setHistory(parsed)
      }
    } catch { /* ignore */ }
  }, [])

  // ── Scroll to bottom on new messages ──
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isLoading])

  // ── Save history to localStorage ──
  const saveHistory = useCallback((items: HistoryItem[]) => {
    setHistory(items)
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(items))
    } catch { /* ignore */ }
  }, [])

  // ── Display messages (real or sample) ──
  const displayMessages = sampleDataOn && messages.length === 0 ? SAMPLE_MESSAGES : messages
  const displayHistory = sampleDataOn && history.length === 0 ? SAMPLE_HISTORY : history

  // ── Filter history ──
  const filteredHistory = displayHistory.filter((item) => {
    if (!historySearch) return true
    const q = historySearch.toLowerCase()
    return (
      item.contentType.toLowerCase().includes(q) ||
      item.userMessage.toLowerCase().includes(q)
    )
  })

  // ── Send message ──
  const handleSend = async () => {
    const trimmed = inputValue.trim()
    if (!trimmed || isLoading) return

    const userMsg: ChatMessage = {
      id: generateId(),
      role: 'user',
      content: trimmed,
      timestamp: Date.now(),
      contentType: selectedContentType,
    }

    setMessages(prev => [...prev, userMsg])
    setInputValue('')
    setIsLoading(true)
    setActiveAgentId(AGENT_ID)

    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
    }

    try {
      const fullMessage = `[Content Type: ${selectedContentType}]\n\n${trimmed}`
      const result = await callAIAgent(fullMessage, AGENT_ID, {
        session_id: sessionId,
      })

      if (result.success) {
        const parsed = parseAgentResponse(result)
        const assistantMsg: ChatMessage = {
          id: generateId(),
          role: 'assistant',
          content: '',
          timestamp: Date.now(),
          parsedContent: parsed,
          contentType: parsed?.content_type || selectedContentType,
        }
        setMessages(prev => [...prev, assistantMsg])

        if (parsed) {
          const histItem: HistoryItem = {
            id: generateId(),
            contentType: parsed.content_type || selectedContentType,
            userMessage: trimmed,
            agentResponse: parsed,
            timestamp: Date.now(),
            sessionId,
          }
          saveHistory([histItem, ...history])
        }
      } else {
        const errorMsg: ChatMessage = {
          id: generateId(),
          role: 'error',
          content: result.error || 'Failed to generate content. Please try again.',
          timestamp: Date.now(),
        }
        setMessages(prev => [...prev, errorMsg])
      }
    } catch (err) {
      const errorMsg: ChatMessage = {
        id: generateId(),
        role: 'error',
        content: 'Network error. Please check your connection and try again.',
        timestamp: Date.now(),
      }
      setMessages(prev => [...prev, errorMsg])
    } finally {
      setIsLoading(false)
      setActiveAgentId(null)
    }
  }

  // ── Key handler for Enter ──
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  // ── Load history item ──
  const loadHistoryItem = (item: HistoryItem) => {
    const userMsg: ChatMessage = {
      id: generateId(),
      role: 'user',
      content: item.userMessage,
      timestamp: item.timestamp,
      contentType: item.contentType,
    }
    const assistantMsg: ChatMessage = {
      id: generateId(),
      role: 'assistant',
      content: '',
      timestamp: item.timestamp + 1000,
      parsedContent: item.agentResponse,
      contentType: item.contentType,
    }
    setMessages([userMsg, assistantMsg])
    if (window.innerWidth < 768) {
      setSidebarOpen(false)
    }
  }

  // ── Click suggested prompt ──
  const handleSuggestion = (prompt: string, type: string) => {
    const matchedType = CONTENT_TYPES.find(t => t === type)
    if (matchedType) setSelectedContentType(matchedType)
    setInputValue(prompt)
    textareaRef.current?.focus()
  }

  // ── Auto-resize textarea ──
  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInputValue(e.target.value)
    const el = e.target
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, 160) + 'px'
  }

  // ── Retry on error ──
  const handleRetry = (errorMsg: ChatMessage) => {
    const idx = messages.indexOf(errorMsg)
    if (idx <= 0) return
    const prevUserMsg = messages.slice(0, idx).reverse().find(m => m.role === 'user')
    if (prevUserMsg) {
      setMessages(prev => prev.filter(m => m.id !== errorMsg.id))
      setInputValue(prevUserMsg.content)
    }
  }

  return (
    <ErrorBoundary>
      <div className="h-screen flex flex-col bg-background text-foreground font-sans overflow-hidden">
        {/* ────── Header ────── */}
        <header className="flex-shrink-0 backdrop-blur-[16px] bg-card/75 border-b border-border px-4 py-3 flex items-center justify-between z-30">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="p-2 rounded-[0.875rem] hover:bg-muted transition-colors md:hidden"
            >
              {sidebarOpen ? <FiX className="w-5 h-5" /> : <FiMenu className="w-5 h-5" />}
            </button>
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="p-2 rounded-[0.875rem] hover:bg-muted transition-colors hidden md:block"
            >
              <FiMenu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center">
                <FiHeart className="w-4 h-4 text-primary-foreground" />
              </div>
              <div>
                <h1 className="text-base font-semibold tracking-tight leading-tight">NephroCare Content Writer</h1>
                <p className="text-xs text-muted-foreground leading-none hidden sm:block">AI-Powered Health Marketing</p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <Label htmlFor="sample-toggle" className="text-xs text-muted-foreground cursor-pointer">Sample Data</Label>
              <Switch
                id="sample-toggle"
                checked={sampleDataOn}
                onCheckedChange={setSampleDataOn}
              />
            </div>
          </div>
        </header>

        {/* ────── Body ────── */}
        <div className="flex flex-1 overflow-hidden relative">
          {/* ────── Sidebar ────── */}
          {sidebarOpen && (
            <div className="absolute md:relative z-20 w-[300px] h-full flex-shrink-0 bg-card/90 backdrop-blur-[16px] border-r border-border flex flex-col">
              {/* Search */}
              <div className="p-3 border-b border-border">
                <div className="relative">
                  <FiSearch className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                  <Input
                    placeholder="Search history..."
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    className="pl-8 h-8 text-xs bg-muted/50"
                  />
                </div>
              </div>

              {/* New chat button */}
              <div className="px-3 py-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full h-8 text-xs gap-1.5"
                  onClick={() => {
                    setMessages([])
                    setSessionId(Date.now().toString(36) + Math.random().toString(36).slice(2))
                  }}
                >
                  <FiEdit3 className="w-3 h-3" />
                  New Content
                </Button>
              </div>

              {/* History list */}
              <ScrollArea className="flex-1">
                <div className="px-3 py-1 space-y-1.5">
                  {filteredHistory.length === 0 && (
                    <p className="text-xs text-muted-foreground text-center py-4">
                      {historySearch ? 'No matching history' : 'No history yet'}
                    </p>
                  )}
                  {filteredHistory.map((item) => (
                    <button
                      key={item.id}
                      onClick={() => loadHistoryItem(item)}
                      className="w-full text-left p-2.5 rounded-[0.875rem] hover:bg-muted/70 transition-colors border border-transparent hover:border-border group"
                    >
                      <div className="flex items-center gap-1.5 mb-1">
                        <Badge variant="secondary" className="text-[10px] px-1.5 py-0">{item.contentType}</Badge>
                        <span className="text-[10px] text-muted-foreground flex items-center gap-0.5">
                          <FiClock className="w-2.5 h-2.5" />
                          {formatTimestamp(item.timestamp)}
                        </span>
                      </div>
                      <p className="text-xs text-foreground/80 leading-snug">{truncate(item.userMessage, 70)}</p>
                    </button>
                  ))}
                </div>
              </ScrollArea>

              {/* Knowledge Base */}
              <Separator />
              <KnowledgeBasePanel />

              {/* Agent Status */}
              <Separator />
              <div className="p-3">
                <h3 className="text-xs font-semibold tracking-tight text-foreground uppercase mb-2">Agent Status</h3>
                <div className="flex items-center gap-2 px-2 py-1.5 rounded-md bg-muted/50">
                  <div className={`w-2 h-2 rounded-full flex-shrink-0 ${activeAgentId ? 'bg-primary animate-pulse' : 'bg-green-500'}`} />
                  <div className="min-w-0">
                    <p className="text-xs font-medium truncate">NephroCare Content Writer</p>
                    <p className="text-[10px] text-muted-foreground truncate">
                      {activeAgentId ? 'Generating content...' : 'Ready'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ── Overlay for mobile sidebar ── */}
          {sidebarOpen && (
            <div
              className="absolute inset-0 bg-black/20 z-10 md:hidden"
              onClick={() => setSidebarOpen(false)}
            />
          )}

          {/* ────── Main Chat Area ────── */}
          <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
            {/* Content Type Chips */}
            <div className="flex-shrink-0 px-4 py-3 border-b border-border bg-card/50 backdrop-blur-[8px]">
              <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
                {CONTENT_TYPES.map((type) => (
                  <button
                    key={type}
                    onClick={() => setSelectedContentType(type)}
                    className={`flex-shrink-0 px-3 py-1.5 rounded-full text-xs font-medium tracking-tight transition-all duration-200 ${selectedContentType === type ? 'bg-primary text-primary-foreground shadow-md shadow-primary/25' : 'bg-secondary text-secondary-foreground hover:bg-secondary/80'}`}
                  >
                    {type}
                  </button>
                ))}
              </div>
            </div>

            {/* Chat Messages */}
            <ScrollArea className="flex-1">
              <div className="px-4 py-6 space-y-6 max-w-3xl mx-auto w-full">
                {/* Welcome State */}
                {displayMessages.length === 0 && !isLoading && (
                  <div className="flex flex-col items-center justify-center py-16 px-4">
                    <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mb-4">
                      <FiHeart className="w-8 h-8 text-primary" />
                    </div>
                    <h2 className="text-xl font-semibold tracking-tight mb-2 text-center">NephroCare Content Writer</h2>
                    <p className="text-sm text-muted-foreground text-center max-w-md mb-8 leading-relaxed">
                      Generate high-converting marketing content for NephroCare kidney health products. Choose a content type and describe what you need.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-lg">
                      {SUGGESTED_PROMPTS.map((prompt, i) => (
                        <button
                          key={i}
                          onClick={() => handleSuggestion(prompt.text, prompt.type)}
                          className="text-left p-3.5 rounded-[0.875rem] border border-border bg-card/80 hover:bg-muted/60 hover:border-primary/30 transition-all duration-200 group"
                        >
                          <Badge variant="secondary" className="text-[10px] px-1.5 py-0 mb-1.5">{prompt.type}</Badge>
                          <p className="text-xs text-foreground/80 leading-snug group-hover:text-foreground transition-colors">{prompt.text}</p>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Messages */}
                {displayMessages.map((msg) => (
                  <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    {msg.role === 'user' && (
                      <div className="max-w-[85%]">
                        <div className="flex items-center gap-1.5 justify-end mb-1">
                          {msg.contentType && (
                            <Badge variant="outline" className="text-[10px] px-1.5 py-0">{msg.contentType}</Badge>
                          )}
                          <span className="text-[10px] text-muted-foreground">{formatTimestamp(msg.timestamp)}</span>
                        </div>
                        <div className="bg-primary text-primary-foreground px-4 py-3 rounded-[0.875rem] rounded-br-sm">
                          <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                        </div>
                      </div>
                    )}

                    {msg.role === 'assistant' && (
                      <div className="max-w-[85%] w-full">
                        <div className="flex items-center gap-1.5 mb-1">
                          <div className="w-5 h-5 rounded-full bg-primary/10 flex items-center justify-center">
                            <FiHeart className="w-2.5 h-2.5 text-primary" />
                          </div>
                          <span className="text-[10px] text-muted-foreground">{formatTimestamp(msg.timestamp)}</span>
                        </div>
                        <div className="bg-card/80 backdrop-blur-[16px] border border-white/[0.18] rounded-[0.875rem] rounded-tl-sm p-4 shadow-sm">
                          {msg.parsedContent ? (
                            <AgentResponseCard parsed={msg.parsedContent} />
                          ) : (
                            <p className="text-sm text-muted-foreground">No structured content returned.</p>
                          )}
                        </div>
                      </div>
                    )}

                    {msg.role === 'error' && (
                      <div className="max-w-[85%] w-full">
                        <div className="bg-destructive/5 border border-destructive/20 rounded-[0.875rem] p-4">
                          <div className="flex items-start gap-2">
                            <FiAlertCircle className="w-4 h-4 text-destructive flex-shrink-0 mt-0.5" />
                            <div className="flex-1">
                              <p className="text-sm text-destructive">{msg.content}</p>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleRetry(msg)}
                                className="mt-2 h-7 text-xs gap-1 text-destructive hover:text-destructive"
                              >
                                <FiRefreshCw className="w-3 h-3" />
                                Retry
                              </Button>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                ))}

                {/* Loading State */}
                {isLoading && (
                  <div className="flex justify-start">
                    <LoadingSkeleton />
                  </div>
                )}

                <div ref={chatEndRef} />
              </div>
            </ScrollArea>

            {/* ────── Input Area ────── */}
            <div className="flex-shrink-0 border-t border-border p-4 bg-card/50 backdrop-blur-[16px]">
              <div className="max-w-3xl mx-auto">
                <div className="flex gap-2 items-end">
                  <div className="flex-1 relative">
                    <textarea
                      ref={textareaRef}
                      value={inputValue}
                      onChange={handleTextareaChange}
                      onKeyDown={handleKeyDown}
                      placeholder="Describe the content you need..."
                      rows={1}
                      disabled={isLoading}
                      className="w-full resize-none rounded-[0.875rem] border border-border bg-background px-4 py-3 text-sm leading-relaxed placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent disabled:opacity-50 transition-all"
                    />
                  </div>
                  <Button
                    onClick={handleSend}
                    disabled={isLoading || !inputValue.trim()}
                    className="h-[46px] px-5 rounded-[0.875rem] bg-primary hover:bg-primary/90 text-primary-foreground font-medium gap-2 shadow-md shadow-primary/25 transition-all duration-200"
                  >
                    {isLoading ? (
                      <FiRefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <FiSend className="w-4 h-4" />
                    )}
                    <span className="hidden sm:inline">Generate</span>
                  </Button>
                </div>
                <p className="text-[10px] text-muted-foreground mt-1.5 px-1">
                  Press Enter to send, Shift+Enter for new line
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </ErrorBoundary>
  )
}
