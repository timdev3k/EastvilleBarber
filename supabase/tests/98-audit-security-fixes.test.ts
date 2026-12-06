// Tes regresi audit keamanan & integritas logika (AUD-01 s/d AUD-05).
import assert from "node:assert/strict"
import { pg, reset, T } from "./helper.ts"

const aut = await import("../functions/api/handlers/auth.ts")
const usr = await import("../functions/api/handlers/user.ts")
const trx = await import("../functions/api/handlers/transaksi.ts")
const dsk = await import("../functions/api/handlers/diskon.ts")
const { hashPin } = await import("../functions/api/util.ts")
const kasir = { id: "u-kasir", nama: "Kasir", role: "Kasir" } as never
const owner = { id: "u-owner", nama: "Owner", role: "Owner" } as never
const hariIni = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date())

async function siapkan() {
  await reset()
  await pg.exec(`
    insert into layanan(nama,harga,custom_price) values
      ('Gold Service',50000,false),
      ('Basic Color: Black, Brown',100000,true);
    insert into absensi(id,tanggal,user_id,nama,role,status) values
      ('a1','${hariIni()}','u-kap1','Kapster Satu','Kapster','Hadir');
  `)
}

Deno.test("AUD-01 input manual: nomorNota tidak rentan PostgREST .or() filter injection", async () => {
  await siapkan()
  await pg.exec(`insert into transaksi(id,tanggal,jam,metode,subtotal,total,status) values ('INV-1','2026-11-01','10.00','Tunai',50000,50000,'Lunas')`)
  for (const nota of ["X,status.eq.Lunas", "X,id.neq.0", "X),id.eq.(INV-1"]) {
    const r = await trx.createTransaksiManual({
      items: [{ tipe: "Layanan", refId: "1", qty: 1, kapsterId: "u-kap1" }],
      metode: "Tunai",
      bayarTunai: 50000,
      tanggal: "2026-11-02",
      jam: "11:00",
      nomorNota: nota,
    }, kasir) as { success: boolean; error?: string }
    assert.equal(r.success, false, nota)
    assert.match(r.error ?? "", /Nomor nota hanya boleh/, nota)
  }
})

Deno.test("AUD-02 login: wildcard '%' tidak memicu DB multiple-rows error & pesan tetap anti-enumerasi", async () => {
  await reset()
  const r = await aut.login({ username: "%", pin: "123456" }) as { success: boolean; error?: string }
  assert.equal(r.success, false)
  assert.equal(r.error?.startsWith("Username atau PIN salah"), true, r.error)
})

Deno.test("AUD-03 createTransaksi: layanan non-custom mengabaikan harga dari klien; custom_price tetap diterima", async () => {
  await siapkan()
  const reguler = await trx.createTransaksi({
    items: [{ tipe: "Layanan", refId: "1", qty: 1, kapsterId: "u-kap1", harga: 100 }],
    metode: "Tunai",
    bayarTunai: 100000,
  }, kasir) as { success: boolean; data?: { total: number } }
  assert.equal(reguler.success, true)
  assert.equal(reguler.data!.total, 50000, "layanan reguler wajib terkunci ke harga DB 50000")

  const custom = await trx.createTransaksi({
    items: [{ tipe: "Layanan", refId: "2", qty: 1, kapsterId: "u-kap1", harga: 175000 }],
    metode: "Tunai",
    bayarTunai: 200000,
  }, kasir) as { success: boolean; data?: { total: number } }
  assert.equal(custom.success, true)
  assert.equal(custom.data!.total, 175000, "layanan custom_price menerima harga kesepakatan 175000")
})

Deno.test("AUD-04 updateUser: menolak username dengan spasi, '%', atau simbol ilegal", async () => {
  await reset()
  for (const bad of ["ka sir", "kasir%", "kasir$1"]) {
    const r = await usr.updateUser({
      token: T.owner,
      id: "u-kasir",
      nama: "Kasir",
      username: bad,
      role: "Kasir",
    }) as { success: boolean }
    assert.equal(r.success, false, bad)
  }
})

Deno.test("AUD-05 updateTransaksi: mempertahankan custom_price & menolak nominal bayar negatif", async () => {
  await siapkan()
  const c = await trx.createTransaksi({
    items: [{ tipe: "Layanan", refId: "2", qty: 1, kapsterId: "u-kap1", harga: 220000 }],
    metode: "Tunai",
    bayarTunai: 220000,
  }, kasir) as { success: boolean; data?: { id: string } }
  assert.equal(c.success, true)

  const uNeg = await trx.updateTransaksi({
    id: c.data!.id,
    items: [{ tipe: "Layanan", refId: "2", qty: 1, kapsterId: "u-kap1", harga: 220000 }],
    metode: "Gabungan",
    bayarQris: -50000,
    bayarTunai: 270000,
  }, owner) as { success: boolean }
  assert.equal(uNeg.success, false, "bayarQris negatif wajib ditolak")

  const uOk = await trx.updateTransaksi({
    id: c.data!.id,
    items: [{ tipe: "Layanan", refId: "2", qty: 1, kapsterId: "u-kap1", harga: 220000 }],
    metode: "Tunai",
    bayarTunai: 220000,
  }, owner) as { success: boolean; data?: { total: number } }
  assert.equal(uOk.success, true)
  assert.equal(uOk.data!.total, 220000, "edit tidak boleh mereset harga custom 220000 menjadi 100000")
})

Deno.test("AUD-23 createTransaksi: Kasir gratis tanpa kode promo 100% wajib PIN Owner valid", async () => {
  await siapkan()
  await pg.exec(`update users set pin_hash='${await hashPin("123456")}' where id='u-owner'`)
  await pg.exec(`insert into kode_diskon(id,kode,nama,persen,berlaku_sampai,jenis,nilai) values ('kd100','FREE100','Gratis Promo',100,'2099-01-01','persen',100)`)

  const tanpaIzin = await trx.createTransaksi({
    items: [{ tipe: "Layanan", refId: "1", qty: 1, kapsterId: "u-kap1" }],
    metode: "Tunai",
    bayarTunai: 0,
    gratis: true,
    alasan: "Kasih gratis diam-diam",
  }, kasir) as { success: boolean; error?: string }
  assert.equal(tanpaIzin.success, false, "gratis tanpa kode promo & tanpa PIN Owner harus ditolak")

  const denganPin = await trx.createTransaksi({
    items: [{ tipe: "Layanan", refId: "1", qty: 1, kapsterId: "u-kap1" }],
    metode: "Tunai",
    bayarTunai: 0,
    gratis: true,
    alasan: "Disetujui Owner",
    pinOtorisasi: "123456",
  }, kasir) as { success: boolean }
  assert.equal(denganPin.success, true, "gratis dengan PIN Owner valid diterima")

  const denganKode = await trx.createTransaksi({
    items: [{ tipe: "Layanan", refId: "1", qty: 1, kapsterId: "u-kap1" }],
    metode: "Tunai",
    bayarTunai: 0,
    gratis: true,
    alasan: "Promo grand opening",
    kodeDiskon: "FREE100",
  }, kasir) as { success: boolean }
  assert.equal(denganKode.success, true, "gratis lewat kode diskon 100% diterima tanpa PIN tambahan")
})

Deno.test("AUD-24 updateTransaksi: menolak kapsterId palsu meski disertai nama kapster", async () => {
  await siapkan()
  const c = await trx.createTransaksi({
    items: [{ tipe: "Layanan", refId: "1", qty: 1, kapsterId: "u-kap1" }],
    metode: "Tunai",
    bayarTunai: 50000,
  }, kasir) as { success: boolean; data?: { id: string } }
  assert.equal(c.success, true)

  const bad = await trx.updateTransaksi({
    id: c.data!.id,
    items: [{ tipe: "Layanan", refId: "1", qty: 1, kapsterId: "u-palsu", kapster: "Nama Palsu" }],
  }, owner) as { success: boolean; error?: string }
  assert.equal(bad.success, false, "kapsterId palsu harus ditolak")
})

Deno.test("AUD-25 cekKodeKasir: mendukung tanggal acuan lampau untuk Input Manual", async () => {
  await reset()
  await pg.exec(`insert into kode_diskon(id,kode,nama,persen,berlaku_sampai,jenis,nilai) values ('kdold','LAMA10','Promo Kemarin',10,'2026-11-05','persen',10)`)
  const tolakHariIni = await dsk.cekKodeKasir({ kode: "LAMA10" }) as { success: boolean }
  assert.equal(tolakHariIni.success, false, "kedaluwarsa hari ini")
  const okLampau = await dsk.cekKodeKasir({ kode: "LAMA10", tanggal: "2026-11-04" }) as { success: boolean }
  assert.equal(okLampau.success, true, "masih berlaku pada tanggal nota manual 2026-11-04")
})

Deno.test("AUD-28 router index.ts: action '__proto__' dan 'constructor' ditolak bersih sebagai aksi tak dikenal", async () => {
  await reset()
  let handler: ((req: Request) => Promise<Response>) | null = null
  ;(Deno as unknown as { serve: (fn: (req: Request) => Promise<Response>) => void }).serve = (fn) => { handler = fn }
  await import("../functions/api/index.ts")
  for (const act of ["__proto__", "constructor", "toString"]) {
    const res = await handler!(new Request("http://local/api", {
      method: "POST",
      body: JSON.stringify({ action: act, token: T.owner }),
    }))
    const j = await res.json() as { success: boolean; error: string }
    assert.equal(j.success, false)
    assert.match(j.error, /Aksi tidak dikenal/, act)
  }
})
