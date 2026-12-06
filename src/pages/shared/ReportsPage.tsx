import { labelPeriode, TANGGAL_MAKS, TANGGAL_MULAI, usePeriodeTersimpan } from "../../utils/tanggal"
import { FormEvent, useEffect, useRef, useState } from "react"
import {
  apiLaporan,
  apiPengaturan,
  apiPengeluaran,
  getToken,
  LaporanKeuangan,
} from "../../api"
import { DemoNotice } from "../../components/common/DemoNotice"
import { ConfirmModal } from "../../components/common/ConfirmModal"
import { Icon } from "../../components/common/Icon"
import { ExportModal } from "../../components/common/ExportModal"
import { SearchSelect } from "../../components/common/SearchSelect"
import { dokumenLaporanKeuangan, dokumenPengeluaran } from "../../utils/dokumenEkspor"
import {
  Button,
  CalendarPicker,
  LoadingState,
  PageTitle,
  rupiah,
  ErrorState,
} from "../../components/common/UI"
import { AppUser, Role } from "../../types"
import {
  ProductDetail,
  CompactDetail,
  ProductTransactionRecord,
  INITIAL_PRODUCT_TRANSACTIONS,
} from "./ProductReportsPage"
import { ReasonDialog } from "./HistoryPage"
import { KalenderBesar } from "../kasir/IzinKapster"

export const barberReport = [
  ["Seva", 124, 12480000, 4992000],
  ["Tata", 97, 9730000, 3892000],
  ["Faisal", 57, 6040000, 2416000],
  ["Fadhil", 111, 11250000, 4500000],
  ["Ferdi", 86, 8750000, 3500000],
]

export function WhatsAppDialog({
  onClose,
  title,
  text,
}: {
  onClose: () => void
  title: string
  text: string
}) {
  return (
    <div className="modal-overlay">
      <section className="simple-modal whatsapp-modal">
        <header>
          <h2>{title}</h2>
          <Button aria-label="Tutup" onClick={onClose}>
            <Icon name="close" />
          </Button>
        </header>
        <pre>
          *Eastville Barbershop*{"\n"}
          {text}
          {"\n\n"}Penjualan batal tidak dihitung.
        </pre>
        <footer>
          <Button
            className="whatsapp-button"
            onClick={() => {
              const pesan = `*Eastville Barbershop*\n${text}\n\nPenjualan batal tidak dihitung.`
              window.open(
                `https://wa.me/?text=${encodeURIComponent(pesan)}`,
                "_blank",
                "noopener",
              )
              onClose()
            }}
          >
            <Icon name="whatsapp" /> Buka WhatsApp
          </Button>
        </footer>
      </section>
    </div>
  )
}

// Dengan token (data asli) laporan dimulai dari nol, bukan angka contoh.
const laporanKosong: LaporanKeuangan = {
  pemasukan: 0,
  tunai: 0,
  qris: 0,
  pengeluaran: 0,
  komisi: 0,
  sisa: 0,
  jumlahTransaksi: 0,
  perHari: [],
  perKapster: [],
  stokMenipis: [],
}

const demoLaporan: LaporanKeuangan = {
  pemasukan: 48750000,
  tunai: 31420000,
  qris: 17330000,
  pengeluaran: 8420000,
  komisi: 18650000,
  sisa: 21680000,
  jumlahTransaksi: 475,
  perHari: [
    { tanggal: "2026-10-01", total: 1540000, tunai: 980000, qris: 560000 },
    { tanggal: "2026-10-05", total: 1820000, tunai: 1200000, qris: 620000 },
    { tanggal: "2026-10-10", total: 2100000, tunai: 1400000, qris: 700000 },
    { tanggal: "2026-10-15", total: 1650000, tunai: 1050000, qris: 600000 },
    { tanggal: "2026-10-20", total: 1950000, tunai: 1150000, qris: 800000 },
    { tanggal: "2026-10-25", total: 2300000, tunai: 1500000, qris: 800000 },
    { tanggal: "2026-10-29", total: 1850000, tunai: 1050000, qris: 800000 },
  ],
  perKapster: barberReport.map((r) => ({
    kapsterId: String(r[0]),
    kapster: String(r[0]),
    pelanggan: Number(r[1]),
    omzet: Number(r[2]),
    komisi: Number(r[3]),
  })),
  stokMenipis: [],
}

interface ExpenseRecord {
  id: string
  date: string
  category: "Perlengkapan" | "Listrik" | "Air" | "Sewa" | "Lain-lain"
  description: string
  amount: number
  status: "Aktif" | "BATAL"
  cancelReason?: string
  dateIso?: string
}

const initialExpenses: ExpenseRecord[] = [
  {
    id: "exp-1",
    date: "29 Okt",
    category: "Perlengkapan",
    description: "Pisau cukur dan sarung tangan",
    amount: 485000,
    status: "Aktif",
  },
  {
    id: "exp-2",
    date: "28 Okt",
    category: "Listrik",
    description: "Token listrik Oktober",
    amount: 750000,
    status: "Aktif",
  },
  {
    id: "exp-3",
    date: "26 Okt",
    category: "Air",
    description: "Tagihan PDAM Oktober",
    amount: 215000,
    status: "Aktif",
  },
  {
    id: "exp-4",
    date: "24 Okt",
    category: "Sewa",
    description: "Sewa tempat bulan November",
    amount: 3500000,
    status: "Aktif",
  },
  {
    id: "exp-5",
    date: "22 Okt",
    category: "Lain-lain",
    description: "Konsumsi rapat tim",
    amount: 280000,
    status: "BATAL",
    cancelReason: "Salah nominal",
  },
  {
    id: "exp-6",
    date: "15 Okt",
    category: "Perlengkapan",
    description: "Handuk dan shampoo salon",
    amount: 640000,
    status: "Aktif",
  },
]

const pad = (n: number) => String(n).padStart(2, "0")
const isoDate = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** Rentang yyyy-MM-dd untuk mode harian (tanggal) atau bulanan (yyyy-MM). */
export function rentangLaporan(
  mode: "Harian" | "Mingguan" | "Bulanan",
  tanggal: string,
  bulan: string,
) {
  if (mode === "Harian") return { dari: tanggal, sampai: tanggal }
  if (mode === "Mingguan") {
    // Senin-Minggu pada pekan yang memuat `tanggal`
    const d = new Date(`${tanggal}T00:00:00`)
    const senin = new Date(d)
    senin.setDate(d.getDate() - ((d.getDay() + 6) % 7))
    const minggu = new Date(senin)
    minggu.setDate(senin.getDate() + 6)
    return { dari: isoDate(senin), sampai: isoDate(minggu) }
  }
  const [y, m] = bulan.split("-").map(Number)
  const akhir = new Date(y, m, 0).getDate()
  return { dari: `${bulan}-01`, sampai: `${bulan}-${pad(akhir)}` }
}

const persen = (bagian: number, total: number) =>
  total > 0 ? Math.round((bagian / total) * 100) : 0

export function ReportsPage({ currentUser, role, onNavigate }: {
  currentUser?: AppUser
  role?: Role
  onNavigate?: (page: string) => void
} = {}) {
  const [wa, setWa] = useState(false)
  const [eksporBuka, setEksporBuka] = useState(false)
  const [eksporPengeluaran, setEksporPengeluaran] = useState(false)
  const [{ mode, tanggal }, setMode, setTanggal] = usePeriodeTersimpan("laporan-keuangan")
  const [reloadKey, setReloadKey] = useState(0)
  const simpanPengeluaran = useRef(false)
  const bulan = tanggal.slice(0, 7)
  const [data, setData] = useState<LaporanKeuangan>(
    getToken() ? laporanKosong : demoLaporan,
  )
  const [live, setLive] = useState(false)
  const [liveError, setLiveError] = useState("")
  const [fetching, setFetching] = useState(false)
  const [productLiveError, setProductLiveError] = useState("")

  const [subTab, setSubTab] =
    useState<"pemasukan" | "pengeluaran" | "komisi" | "omzet">("pemasukan")

  const pilihBagian = (
    bagian: "pemasukan" | "pengeluaran" | "komisi" | "omzet",
  ) => {
    setSubTab(bagian)
    document.getElementById(`laporan-${bagian}`)?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    })
  }
  const [productTab, setProductTab] =
    useState<"transaksi" | "koreksi" | "ringkasan">("transaksi")
  const [productList, setProductList] = useState<ProductTransactionRecord[]>(
    getToken() ? [] : INITIAL_PRODUCT_TRANSACTIONS,
  )
  const [productLive, setProductLive] = useState(false)
  // Tarif komisi asli (mis. 40% / 50% lembur), bukan persen gabungan yang menyesatkan.
  const [tarifKomisi, setTarifKomisi] = useState<number[]>([40, 50])
  useEffect(() => {
    if (!getToken()) return
    let batal = false
    apiPengaturan
      .get()
      .then((p) => {
        if (batal) return
        const semua = [
          p.komisiDefault,
          p.komisiLembur,
          ...p.kapster.map((k) => k.persen),
        ].filter((n): n is number => typeof n === "number" && Number.isFinite(n))
        if (semua.length) setTarifKomisi([...new Set(semua)].sort((a, b) => a - b))
      })
      .catch(() => {})
    return () => {
      batal = true
    }
  }, [])

  // Expenses management state
  const [expensesList, setExpensesList] = useState<ExpenseRecord[]>(
    getToken() ? [] : initialExpenses,
  )
  const [expenseFormOpen, setExpenseFormOpen] = useState(false)
  const [expCategory, setExpCategory] = useState<string>("Lain-lain")
  const [expAmount, setExpAmount] = useState("")
  const [expDescription, setExpDescription] = useState("")
  const [expDate, setExpDate] = useState(() => isoDate(new Date()))
  const [expSearch, setExpSearch] = useState("")
  const [expenseCancelId, setExpenseCancelId] = useState<string | null>(null)
  const [expenseRestoreId, setExpenseRestoreId] = useState<string | null>(null)

  // Edit expense state
  const [editingExpense, setEditingExpense] = useState<ExpenseRecord | null>(null)
  const [editDate, setEditDate] = useState("")
  const [editCategory, setEditCategory] = useState<string>("Lain-lain")
  const [editDesc, setEditDesc] = useState("")
  const [editAmount, setEditAmount] = useState("")
  const [expFormError, setExpFormError] = useState("")

  function formatShortDate(iso: string) {
    try {
      const d = new Date(`${iso}T12:00:00`)
      return new Intl.DateTimeFormat("id-ID", {
        day: "numeric",
        month: "short",
      }).format(d)
    } catch {
      return iso.slice(5)
    }
  }

  function handleOpenEditExpense(row: ExpenseRecord) {
    setEditingExpense(row)
    setEditDate(row.dateIso || isoDate(new Date()))
    setEditCategory(row.category || "Lain-lain")
    setEditDesc(row.description)
    setEditAmount(row.amount ? rupiah(row.amount) : "")
    setExpFormError("")
  }

  async function handleSaveEditExpense(e: React.FormEvent) {
    e.preventDefault()
    if (!editingExpense) return
    const parsedAmount = Number(editAmount.replace(/\D/g, "")) || 0
    if (!parsedAmount || !editDesc.trim()) {
      setExpFormError("Keterangan dan jumlah wajib diisi.")
      return
    }
    if (simpanPengeluaran.current) return
    simpanPengeluaran.current = true
    setExpFormError("")

    const targetId = editingExpense.id
    const updatedDesc = editDesc.trim()
    const updatedDisplayDate = formatShortDate(editDate)

    if (live) {
      try {
        await apiPengeluaran.update({
          id: targetId,
          tanggal: editDate,
          kategori: editCategory,
          deskripsi: updatedDesc,
          jumlah: parsedAmount,
        })
        const updated = await apiPengeluaran.list()
        setExpensesList(updated as ExpenseRecord[])
        const updatedKeuangan = await apiLaporan.keuangan(
          rentangLaporan(mode, tanggal, bulan),
        )
        setData(updatedKeuangan)
        setEditingExpense(null)
      } catch (err) {
        setExpFormError(
          err instanceof Error ? err.message : "Gagal menyimpan perubahan.",
        )
      } finally {
        simpanPengeluaran.current = false
      }
      return
    }

    setExpensesList((prev) =>
      prev.map((item) =>
        item.id === targetId
          ? {
              ...item,
              dateIso: editDate,
              date: updatedDisplayDate,
              category: editCategory as ExpenseRecord["category"],
              description: updatedDesc,
              amount: parsedAmount,
            }
          : item,
      ),
    )
    setEditingExpense(null)
    simpanPengeluaran.current = false
  }

  useEffect(() => {
    if (!getToken()) return
    let batal = false
    setFetching(true)
    Promise.all([
      apiLaporan.keuangan(rentangLaporan(mode, tanggal, bulan)),
      apiPengeluaran.list().catch(() => null),
    ])
      .then(([d, exp]) => {
        if (batal) return
        setData(d)
        if (Array.isArray(exp)) setExpensesList(exp as ExpenseRecord[])
        setLive(true)
        setLiveError("")
      })
      .catch((e) => {
        console.error("Gagal memuat laporan keuangan:", e)
        // Data periode sebelumnya tidak boleh tampil di bawah periode baru
        if (!batal) {
          setLive(false)
          setLiveError(e instanceof Error ? e.message : "gagal memuat data")
        }
      })
      .finally(() => !batal && setFetching(false))
    return () => {
      batal = true
    }
  }, [mode, tanggal, bulan, reloadKey])

  useEffect(() => {
    if (!getToken()) {
      setProductLiveError("belum login ke server (token tidak ada)")
      return
    }
    let batal = false
    apiLaporan
      .produk({
        dari: rentangLaporan(mode, tanggal, bulan).dari,
        sampai: rentangLaporan(mode, tanggal, bulan).sampai,
      })
      .then((rows) => {
        if (batal) return
        setProductList(rows as ProductTransactionRecord[])
        setProductLive(true)
        setProductLiveError("")
      })
      .catch((e) => {
        console.error("Gagal memuat laporan produk:", e)
        if (!batal)
          setProductLiveError(
            e instanceof Error ? e.message : "gagal memuat data",
          )
      })
    return () => {
      batal = true
    }
  }, [mode, tanggal, bulan])

  const juta = (n: number) => rupiah(n)
  const rentang = rentangLaporan(mode, tanggal, bulan)
  const periode =
    mode === "Harian"
      ? tanggal
      : mode === "Mingguan"
        ? `${rentang.dari} s/d ${rentang.sampai}`
        : bulan

  const ringkasWa = `Periode: ${periode}\nPemasukan: ${juta(data.pemasukan)}\nPengeluaran: ${juta(data.pengeluaran)}\nKomisi: ${juta(data.komisi)}\n${
    "Sisa Owner"
  }: ${juta(data.sisa)}`

  // Expense Handlers
  async function handleCreateExpense(e: FormEvent) {
    e.preventDefault()
    const parsedAmount = Number(expAmount.replace(/\D/g, "")) || 0
    if (!parsedAmount || !expDescription.trim()) {
      setExpFormError("Keterangan dan harga wajib diisi.")
      return
    }
    if (simpanPengeluaran.current) return
    simpanPengeluaran.current = true
    setExpFormError("")

    if (live) {
      try {
        await apiPengeluaran.create({
          tanggal: expDate,
          kategori: expCategory as any,
          deskripsi: expDescription.trim(),
          jumlah: parsedAmount,
        })
        const updated = await apiPengeluaran.list()
        setExpensesList(updated as ExpenseRecord[])
        const updatedKeuangan = await apiLaporan.keuangan(
          rentangLaporan(mode, tanggal, bulan),
        )
        setData(updatedKeuangan)
        setExpAmount("")
        setExpDescription("")
        setExpenseFormOpen(false)
      } catch (err) {
        setExpFormError(
          err instanceof Error ? err.message : "Gagal menyimpan pengeluaran.",
        )
      } finally {
        simpanPengeluaran.current = false
      }
      return
    }

    const newRec: ExpenseRecord = {
      id: `exp-${Date.now()}`,
      date: expDate.slice(5),
      category: expCategory as ExpenseRecord["category"] || "Lain-lain",
      description: expDescription.trim(),
      amount: parsedAmount,
      status: "Aktif",
    }
    setExpensesList([newRec, ...expensesList])
    setExpAmount("")
    setExpDescription("")
    setExpenseFormOpen(false)
    simpanPengeluaran.current = false
  }

  function handleToggleExpenseStatus(id: string) {
    const item = expensesList.find((expense) => expense.id === id)
    if (!item) return

    if (item.status === "BATAL") {
      setExpenseRestoreId(id)
      return
    }

    if (live) {
      setExpenseCancelId(id)
      return
    }

    setExpensesList((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              status: item.status === "Aktif" ? "BATAL" : "Aktif",
              cancelReason:
                item.status === "Aktif"
                  ? "Dibatalkan secara manual"
                  : undefined,
            }
          : item,
      ),
    )
  }

  const filteredExpenses = expensesList
    .filter((r) => {
      const matchSearch =
        r.description.toLowerCase().includes(expSearch.toLowerCase()) ||
        r.category.toLowerCase().includes(expSearch.toLowerCase())
      return matchSearch
    })
    .sort((a, b) => {
      // Yang belum dibatalkan (Aktif) selalu berada di atas yang sudah dibatalkan (BATAL)
      if (a.status !== b.status) {
        return a.status === "Aktif" ? -1 : 1
      }
      return 0
    })
  const expenseToRestore =
    expensesList.find((expense) => expense.id === expenseRestoreId) ?? null

  const expenseTableRef = useRef<HTMLDivElement>(null)
  const commissionTableRef = useRef<HTMLDivElement>(null)
  const [expenseScrollable, setExpenseScrollable] = useState(
    () => filteredExpenses.length > 6,
  )
  const [commissionScrollable, setCommissionScrollable] = useState(
    () => data.perKapster.length > 6,
  )

  useEffect(() => {
    const el = expenseTableRef.current
    const check = () => {
      if (!el) {
        setExpenseScrollable(filteredExpenses.length > 6)
        return
      }
      setExpenseScrollable(el.scrollHeight > 360 || filteredExpenses.length > 6)
    }
    check()
    if (!el) return
    const ro = new ResizeObserver(check)
    ro.observe(el)
    return () => ro.disconnect()
  }, [filteredExpenses])

  useEffect(() => {
    const el = commissionTableRef.current
    const check = () => {
      if (!el) {
        setCommissionScrollable(data.perKapster.length > 6)
        return
      }
      setCommissionScrollable(el.scrollHeight > 360 || data.perKapster.length > 6)
    }
    check()
    if (!el) return
    const ro = new ResizeObserver(check)
    ro.observe(el)
    return () => ro.disconnect()
  }, [data.perKapster])

  // Rincian persen terhadap pemasukan
  const persenTunai = persen(data.tunai, data.pemasukan)
  const persenQris = persen(data.qris, data.pemasukan)
  const persenPengeluaran = persen(data.pengeluaran, data.pemasukan)
  const persenSisa = persen(data.sisa, data.pemasukan)
  const jumlahKapsterBerkomisi = data.perKapster.filter((k) => k.komisi > 0).length

  /** Buka Riwayat Transaksi dengan filter awal: periode laporan (mode + tanggal), plus metode atau kapster. */
  function bukaRiwayat(filter: { metode?: string; kapster?: string }) {
    try {
      sessionStorage.setItem("eastville_riwayat_mode", mode)
      sessionStorage.setItem("eastville_riwayat_tanggal", tanggal)
      if (filter.metode) sessionStorage.setItem("eastville_riwayat_metode", filter.metode)
      if (filter.kapster) sessionStorage.setItem("eastville_riwayat_kapster", filter.kapster)
    } catch {
      /* filter awal hanya kemudahan */
    }
    onNavigate?.("RiwayatTransaksi")
  }

  const kpis = [
    { key: "pemasukan", icon: "cash", tone: "sage", label: "Pemasukan", value: data.pemasukan, detail: `${data.jumlahTransaksi} transaksi` },
    { key: "pengeluaran", icon: "expense", tone: "amber", label: "Pengeluaran", value: data.pengeluaran, detail: data.pemasukan > 0 ? `${persenPengeluaran}% pemasukan` : "Belum ada" },
    { key: "komisi", icon: "people", tone: "brass", label: "Komisi", value: data.komisi, detail: jumlahKapsterBerkomisi > 0 ? `untuk ${jumlahKapsterBerkomisi} kapster` : "Belum ada" },
    { key: "omzet", icon: "wallet", tone: "dark", label: "Sisa Bersih", value: data.sisa, detail: data.pemasukan > 0 ? `${persenSisa}% pemasukan` : "Belum ada" },
  ] as const

  const gagalMuat = Boolean(getToken()) && !live && Boolean(liveError)
  if (gagalMuat) {
    return (
      <div className="content">
        <ErrorState
          title="Laporan gagal dimuat"
          message={liveError}
          onRetry={() => setReloadKey((k) => k + 1)}
        />
      </div>
    )
  }

  if (Boolean(getToken()) && !live && !liveError) {
    return (
      <div className="content">
        <LoadingState message="Memuat laporan keuangan..." />
      </div>
    )
  }

  return (
    <div className="content report-page">
      <DemoNotice live={live} error={liveError} />

      <div className="report-toolbar report-toolbar-ekspor">
        <CalendarPicker
          max={TANGGAL_MAKS()}
          min={TANGGAL_MULAI}
          value={tanggal}
          label={labelPeriode(mode, tanggal)}
          bulanSaja={mode === "Bulanan"}
          popupHeader={
            <div className="segmented history-periode" role="group" aria-label="Periode">
              {(["Harian", "Mingguan", "Bulanan"] as const).map((m) => (
                <Button
                  className={mode === m ? "active" : ""}
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                >
                  {m}
                </Button>
              ))}
            </div>
          }
          onChange={(d) => d && setTanggal(d)}
        />
        <div className="report-export-buttons">
          <Button className="secondary-button" onClick={() => setEksporBuka(true)}>
            <Icon name="download" /> Ekspor
          </Button>
          <Button className="whatsapp-button" onClick={() => setWa(true)}>
            <Icon name="whatsapp" /> WhatsApp
          </Button>
        </div>
      </div>

      <div className="od-kpis" style={fetching ? { opacity: 0.6 } : undefined}>
        {kpis.map((k) => {
          const statis = false
          const isi = (
            <span className="od-kpi-body">
              <span className={`kpi-icon ${k.tone}`}>
                <Icon name={k.icon} />
              </span>
              <span className="od-kpi-text">
                <span className="od-kpi-label">{k.label}</span>
                <strong className="od-kpi-value">{rupiah(k.value)}</strong>
                <span className="od-kpi-detail">{k.detail}</span>
              </span>
            </span>
          )
          return statis ? (
            <div key={k.key} className="od-kpi od-kpi-static">
              {isi}
            </div>
          ) : (
            <button
              key={k.key}
              type="button"
              className={`od-kpi${subTab === k.key ? " is-active" : ""}`}
              aria-label={`${k.label} ${rupiah(k.value)}, lihat rincian`}
              onClick={() => pilihBagian(k.key)}
            >
              {isi}
            </button>
          )
        })}
      </div>

      <section id="laporan-pemasukan" className="panel lk-panel report-section">
        <div className="lk-head">
          <h3>Pemasukan</h3>
        </div>
        <div className="lk-pay">
          {([
            ["Tunai", data.tunai, persenTunai],
            ["QRIS", data.qris, persenQris],
          ] as const).map(([nama, nilai, pct]) => (
            <button
              key={nama}
              type="button"
              className="lk-pay-card"
              aria-label={`Pembayaran ${nama} ${rupiah(nilai)}, buka Riwayat Transaksi ${nama}`}
              onClick={() => bukaRiwayat({ metode: nama })}
            >
              <span className="lk-pay-main">
                <strong>{nama}</strong>
                <small>{pct}% pemasukan</small>
              </span>
              <b>{rupiah(nilai)}</b>
              <Icon name="chevron" className="od-turn-right od-go" />
            </button>
          ))}
        </div>
      </section>

      {/* SUB-VIEW 2: TAB PENGELUARAN (INTEGRASI PENGELUARAN.TSX) */}
      <div id="laporan-pengeluaran" className="report-section">
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <section className="panel lk-panel report-pengeluaran">
            <div className="lk-head">
              <h3>Pengeluaran</h3>
              <Button className="secondary-button lk-head-ekspor" onClick={() => setEksporPengeluaran(true)}>
                <Icon name="download" /> Ekspor
              </Button>
            </div>

            <div className="expense-toolbar filters">
              <div className="search">
                <Icon name="search" />
                <input
                  placeholder="Cari keterangan..."
                  value={expSearch}
                  onChange={(e) => setExpSearch(e.target.value)}
                />
              </div>
              <Button
                className="primary-button expense-add-button"
                onClick={() => {
                  setExpFormError("")
                  setExpenseFormOpen(true)
                }}
              >
                <Icon name="plus" />
                <span>Tambah</span>
              </Button>
            </div>

            <div
              ref={expenseTableRef}
              className={`expense-table-scroll expense-table-compact${expenseScrollable ? " is-scrollable" : ""}`}
            >
              <div className="expense-head">
                <span>Tanggal</span>
                <span>Keterangan</span>
                <span>Harga</span>
                <span>Aksi</span>
              </div>

              {filteredExpenses.map((row) => (
                <div
                  className={`expense-row ${
                    row.status === "BATAL" ? "voided" : ""
                  }`}
                  key={row.id}
                >
                  <span>{row.date}</span>
                  <span>
                    {row.description}
                    {row.status === "BATAL" && (
                      <small>{row.cancelReason || "Dibatalkan"}</small>
                    )}
                  </span>
                  <strong>{rupiah(row.amount)}</strong>
                  <div className="expense-actions">
                    {row.status === "BATAL" ? (
                      <Button
                        className="secondary-button"
                        onClick={() => handleToggleExpenseStatus(row.id)}
                        title="Pulihkan pengeluaran"
                      >
                        <Icon name="restore" /> Pulihkan
                      </Button>
                    ) : (
                      <>
                        <Button
                          className="secondary-button"
                          onClick={() => handleOpenEditExpense(row)}
                          title="Ubah pengeluaran"
                        >
                          <Icon name="pencil" /> Ubah
                        </Button>
                        <Button
                          className="danger-button"
                          onClick={() => handleToggleExpenseStatus(row.id)}
                          title="Hapus pengeluaran"
                        >
                          <Icon name="trash" /> Hapus
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ))}

              {filteredExpenses.length === 0 && (
                <div className="lk-empty">
                  Tidak ada data pengeluaran yang cocok dengan pencarian.
                </div>
              )}
            </div>
          </section>
        </div>
      </div>

      {/* SUB-VIEW 3: TAB TOTAL KOMISI */}
      <div id="laporan-komisi" className="report-section">
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <section className="panel lk-panel report-komisi">
            <div className="lk-head">
              <h3>Komisi kapster</h3>
            </div>

            <div
              ref={commissionTableRef}
              className={`commission-table-scroll${commissionScrollable ? " is-scrollable" : ""}`}
            >
              <div className="report-head">
                <span>Kapster</span>
                <span>Transaksi</span>
                <span>Komisi</span>
              </div>

              {data.perKapster.map((k) => (
                <div
                  className="report-row is-tap"
                  key={k.kapsterId + k.kapster}
                  role="link"
                  tabIndex={0}
                  aria-label={`Komisi ${k.kapster}, buka Riwayat Transaksi`}
                  onClick={() => bukaRiwayat({ kapster: k.kapster })}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") bukaRiwayat({ kapster: k.kapster })
                  }}
                >
                  <div>
                    <strong>{k.kapster}</strong>
                  </div>
                  <span>{k.pelanggan} transaksi</span>
                  <b className="lk-komisi">{rupiah(k.komisi)}</b>
                </div>
              ))}

              {data.perKapster.length === 0 && (
                <div className="lk-empty">
                  Belum ada data komisi kapster pada periode ini.
                </div>
              )}
            </div>
          </section>
        </div>
      </div>

      <section id="laporan-omzet" className="panel lk-panel report-section">
        <div className="lk-head">
          <h3>Sisa bersih</h3>
          <strong className="lk-net">{rupiah(data.sisa)}</strong>
        </div>
        <div className="lk-calc">
          {([
            ["Pemasukan", "+", data.pemasukan, "", "plus"],
            ["Pengeluaran", "-", data.pengeluaran, `${persenPengeluaran}%`, "minus"],
            ["Komisi kapster", "-", data.komisi, tarifKomisi.map((n) => `${n}%`).join(" / "), "minus"],
          ] as const).map(([nama, tanda, nilai, pct, tone]) => (
            <div key={nama} className={`lk-calc-row ${tone}`}>
              <span>{nama}</span>
              <small>{pct}</small>
              <b>
                {tanda} {rupiah(nilai)}
              </b>
            </div>
          ))}
          <div className="lk-calc-row total">
            <span>Sisa bersih</span>
            <small>{persenSisa}%</small>
            <b>{rupiah(data.sisa)}</b>
          </div>
        </div>
      </section>

      {/* Modal Tambah Pengeluaran: kalender di kiri, form di kanan (HP: tanggal di atas) */}
      {expenseFormOpen && (
        <div className="modal-overlay">
          <form
            className="simple-modal expense-form lk-exp-form"
            onSubmit={handleCreateExpense}
          >
            <header>
              <h2>Tambah pengeluaran</h2>
              <Button type="button" onClick={() => setExpenseFormOpen(false)}>
                <Icon name="close" />
              </Button>
            </header>
            <div className="lk-exp-body">
              <div className="lk-exp-cal">
                <KalenderBesar
                  izin={{}}
                  min={TANGGAL_MULAI}
                  onChange={setExpDate}
                  value={expDate}
                />
              </div>
              <label className="lk-exp-date">
                <span>Tanggal</span>
                <CalendarPicker
                  max={TANGGAL_MAKS()}
                  min={TANGGAL_MULAI}
                  value={expDate}
                  onChange={(d) => d && setExpDate(d)}
                />
              </label>
              <div className="lk-exp-fields">
                <label>
                  <span>Kategori</span>
                  <SearchSelect
                    aria-label="Kategori pengeluaran"
                    value={expCategory}
                    onChange={(e) => setExpCategory(e.target.value)}
                  >
                    {(["Perlengkapan", "Listrik", "Air", "Sewa", "Lain-lain"] as const).map((k) => (
                      <option key={k} value={k}>{k}</option>
                    ))}
                  </SearchSelect>
                </label>
                <label>
                  <span>Keterangan</span>
                  <input
                    placeholder="Misal: Beli sabun cuci rambut 2 botol"
                    value={expDescription}
                    onChange={(e) => setExpDescription(e.target.value)}
                    required
                  />
                </label>
                <label>
                  <span>Harga (Rp)</span>
                  <input
                    inputMode="numeric"
                    placeholder="Contoh: 150.000"
                    value={expAmount}
                    onChange={(e) => {
                      const num = Number(e.target.value.replace(/\D/g, ""))
                      setExpAmount(num ? rupiah(num) : "")
                    }}
                    required
                  />
                </label>
                {expFormError && (
                  <div className="info-banner" role="alert">
                    <Icon name="alert" />
                    <span>{expFormError}</span>
                  </div>
                )}
                <div className="lk-exp-actions is-single">
                  <Button className="primary-button" type="submit">
                    Simpan
                  </Button>
                </div>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Modal Koreksi Pengeluaran */}
      {editingExpense && (
        <div className="modal-overlay">
          <form
            className="simple-modal expense-form lk-exp-form"
            onSubmit={handleSaveEditExpense}
          >
            <header>
              <h2>Koreksi Pengeluaran</h2>
              <Button type="button" onClick={() => setEditingExpense(null)}>
                <Icon name="close" />
              </Button>
            </header>
            <div className="lk-exp-body">
              <div className="lk-exp-cal">
                <KalenderBesar
                  izin={{}}
                  min={TANGGAL_MULAI}
                  onChange={setEditDate}
                  value={editDate}
                />
              </div>
              <label className="lk-exp-date">
                <span>Tanggal</span>
                <CalendarPicker
                  max={TANGGAL_MAKS()}
                  min={TANGGAL_MULAI}
                  value={editDate}
                  onChange={(d) => d && setEditDate(d)}
                />
              </label>
              <div className="lk-exp-fields">
                <label>
                  <span>Kategori</span>
                  <SearchSelect
                    aria-label="Kategori pengeluaran"
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                  >
                    {(["Perlengkapan", "Listrik", "Air", "Sewa", "Lain-lain"] as const).map((k) => (
                      <option key={k} value={k}>{k}</option>
                    ))}
                  </SearchSelect>
                </label>
                <label>
                  <span>Keterangan</span>
                  <input
                    placeholder="Misal: Beli sabun cuci rambut 2 botol"
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                    required
                  />
                </label>
                <label>
                  <span>Harga (Rp)</span>
                  <input
                    inputMode="numeric"
                    placeholder="Contoh: 150.000"
                    value={editAmount}
                    onChange={(e) => {
                      const num = Number(e.target.value.replace(/\D/g, ""))
                      setEditAmount(num ? rupiah(num) : "")
                    }}
                    required
                  />
                </label>
                {expFormError && (
                  <div className="info-banner" role="alert">
                    <Icon name="alert" />
                    <span>{expFormError}</span>
                  </div>
                )}
                <div className="lk-exp-actions is-single">
                  <Button className="primary-button" type="submit">
                    Simpan
                  </Button>
                </div>
              </div>
            </div>
          </form>
        </div>
      )}

      {expenseCancelId && (
        <ReasonDialog
          title="Hapus Pengeluaran"
          warning="Pengeluaran tidak dihapus permanen, hanya ditandai BATAL dan bisa dipulihkan."
          onClose={() => setExpenseCancelId(null)}
          showCloseButton={true}
          onConfirm={async (alasan) => {
            await apiPengeluaran.batalkan(expenseCancelId, alasan)
            const updated = await apiPengeluaran.list()
            setExpensesList(updated as ExpenseRecord[])
            const updatedKeuangan = await apiLaporan.keuangan(
              rentangLaporan(mode, tanggal, bulan),
            )
            setData(updatedKeuangan)
          }}
        />
      )}

      {expenseRestoreId && expenseToRestore && (
        <ConfirmModal
          title="Pulihkan pengeluaran?"
          eyebrow="Pulihkan Pengeluaran"
          requireReason
          reasonLabel="Alasan pemulihan"
          reasonPlaceholder="Contoh: pengeluaran sebelumnya dibatalkan karena salah input..."
          minReasonLength={3}
          validateReasonOnSubmit
          confirmText="Pulihkan Pengeluaran"
          confirmTone="primary"
          compact
          onClose={() => setExpenseRestoreId(null)}
          onConfirm={async (alasan) => {
            if (live) {
              await apiPengeluaran.aktifkan(expenseToRestore.id, alasan)
              const updated = await apiPengeluaran.list()
              setExpensesList(updated as ExpenseRecord[])
              const updatedKeuangan = await apiLaporan.keuangan(
                rentangLaporan(mode, tanggal, bulan),
              )
              setData(updatedKeuangan)
            } else {
              setExpensesList((prev) =>
                prev.map((expense) =>
                  expense.id === expenseToRestore.id
                    ? { ...expense, status: "Aktif", cancelReason: undefined }
                    : expense,
                ),
              )
            }
            setExpenseRestoreId(null)
          }}
        />
      )}

      {eksporPengeluaran && (
        <ExportModal
          judul="Ekspor Pengeluaran"
          onBuat={dokumenPengeluaran}
          onClose={() => setEksporPengeluaran(false)}
        />
      )}

      {eksporBuka && (
        <ExportModal
          judul="Ekspor Laporan Keuangan"
          onBuat={dokumenLaporanKeuangan}
          onClose={() => setEksporBuka(false)}
        />
      )}

      {wa && (
        <WhatsAppDialog
          onClose={() => setWa(false)}
          title="Laporan Keuangan"
          text={ringkasWa}
        />
      )}
    </div>
  )
}

export default ReportsPage
