import { Router, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { ConferenceStatus } from '@prisma/client';
import { ConferenceService } from './conference.service';
import { prisma } from '../../utils/prisma';
import { normalizeStudentNo, normalizeVietnamese } from '../../utils/normalize';
import {
  requireAccount,
  requireAdmin,
  requirePermission,
  requireScopedAccountOrDevice,
  requirePermissionOrDevice,
} from '../../middleware/auth.middleware';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 30 * 1024 * 1024 } });
const uploadPhoto = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });
const uploadBulkPhotos = multer({ storage: multer.memoryStorage(), limits: { fileSize: 250 * 1024 * 1024, files: 100 } });
const MAX_SINGLE_IMAGE_BYTES = 50 * 1024 * 1024;
const MAX_ZIP_IMAGE_ENTRIES = 500;
const CONF_PHOTOS_DIR = path.resolve(process.cwd(), 'uploads', 'conference-photos');
const CONF_HONOR_PHOTOS_DIR = path.resolve(process.cwd(), 'uploads', 'conference-honor-photos');
const requireConferenceManager = [requireAdmin, requirePermission('canManageAttendance')];
const requireConferenceScanner = [requireScopedAccountOrDevice, requirePermissionOrDevice('canManageAttendance')];

function detectImageExt(buf: Buffer): { ext: string; mime: string } | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' };
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return { ext: 'png', mime: 'image/png' };
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

function isZipBuffer(buf: Buffer, name?: string): boolean {
  if (buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05)) {
    return true;
  }
  return Boolean(name && /\.zip$/i.test(name));
}

function decodeEntryName(raw: string): string {
  let out = raw || '';
  try {
    const decoded = Buffer.from(out, 'latin1').toString('utf8');
    if (!decoded.includes('\ufffd')) out = decoded;
  } catch {
    // keep original
  }
  return out.normalize('NFC');
}

const scanSchema = (body: any) => ({
  uid: typeof body?.uid === 'string' ? body.uid : '',
  requestId: typeof body?.requestId === 'string' ? body.requestId : undefined,
  platform: typeof body?.platform === 'string' ? body.platform : undefined,
  deviceId: typeof body?.deviceId === 'string' ? body.deviceId : undefined,
});

function handleKnownError(res: Response, err: any) {
  const status = typeof err?.httpStatus === 'number' ? err.httpStatus : 400;
  res.status(status).json({
    success: false,
    message: err?.message || 'Thao tác không thành công',
    ...(err?.conflictParticipant ? { conflictParticipant: err.conflictParticipant } : {}),
  });
}

// =========================================================================
// PUBLIC / TOKENIZED ENDPOINTS (Must be mounted BEFORE /:id)
// =========================================================================

router.get('/photos/:conferenceId/:fileName', (req: Request, res: Response) => {
  const confId = String(req.params.conferenceId || '');
  const fileName = String(req.params.fileName || '');
  if (!/^[a-zA-Z0-9_-]{4,64}$/.test(confId) || !/^[a-zA-Z0-9_-]{4,80}\.(jpg|jpeg|png|webp)$/.test(fileName)) {
    res.status(400).json({ success: false, message: 'Đường dẫn ảnh không hợp lệ' });
    return;
  }
  const filePath = path.join(CONF_PHOTOS_DIR, confId, fileName);
  if (!fs.existsSync(filePath)) {
    res.status(404).end();
    return;
  }
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.sendFile(filePath);
});

router.get('/honor-photos/:conferenceId/:fileName', (req: Request, res: Response) => {
  const confId = String(req.params.conferenceId || '');
  const fileName = String(req.params.fileName || '');
  if (!/^[a-zA-Z0-9_-]{4,64}$/.test(confId) || !/^[a-zA-Z0-9_-]{4,80}\.(jpg|jpeg|png|webp)$/.test(fileName)) {
    res.status(400).json({ success: false, message: 'Đường dẫn ảnh không hợp lệ' });
    return;
  }
  const filePath = path.join(CONF_HONOR_PHOTOS_DIR, confId, fileName);
  if (!fs.existsSync(filePath)) {
    res.status(404).end();
    return;
  }
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.sendFile(filePath);
});

router.get('/public/live/:token', async (req: Request, res: Response) => {
  const board = await ConferenceService.publicLiveBoardByToken(String(req.params.token || ''));
  if (!board) {
    res.status(404).json({ success: false, message: 'Liên kết trình chiếu không hợp lệ hoặc đã bị thu hồi' });
    return;
  }
  res.json({ success: true, data: board });
});

router.get('/public/lookup/:code', async (req: Request, res: Response) => {
  try {
    const conf = await ConferenceService.publicLookupConference(String(req.params.code || ''));
    if (!conf) {
      res.status(404).json({ success: false, message: 'Không tìm thấy Hội nghị' });
      return;
    }
    res.json({ success: true, data: conf });
  } catch (err: any) {
    if (err?.httpStatus) return handleKnownError(res, err);
    throw err;
  }
});

router.get('/public/lookup/:code/search', async (req: Request, res: Response) => {
  try {
    const data = await ConferenceService.publicSearchSeat(String(req.params.code || ''), String(req.query.q || ''));
    if (!data) {
      res.status(404).json({ success: false, message: 'Không tìm thấy Hội nghị' });
      return;
    }
    res.json({ success: true, data });
  } catch (err: any) {
    if (err?.httpStatus) return handleKnownError(res, err);
    throw err;
  }
});

// =========================================================================
// SELF-SERVICE CONFERENCE PORTAL FOR STAFF / DELEGATES (View & Self Check-in)
// =========================================================================

async function resolveCurrentStudentForAccount(admin: { id: string; staffCode?: string | null; username?: string }) {
  let person = await prisma.student.findUnique({ where: { id: admin.id } });
  if (!person && admin.staffCode) {
    person = await prisma.student.findUnique({
      where: { studentNoNormalized: normalizeStudentNo(admin.staffCode) },
    });
  }
  return person;
}

router.get('/my', requireAccount, async (req: Request, res: Response) => {
  const person = await resolveCurrentStudentForAccount(req.admin!);
  const conferences = await prisma.conference.findMany({
    where: { status: { in: ['OPEN', 'DRAFT', 'CLOSED'] } },
    orderBy: [{ status: 'asc' }, { eventDate: 'desc' }, { createdAt: 'desc' }],
    select: {
      id: true,
      code: true,
      name: true,
      description: true,
      eventDate: true,
      startTime: true,
      endTime: true,
      location: true,
      status: true,
      settings: true,
      _count: { select: { participants: true } },
    },
  });

  const myPartMap = new Map<string, any>();
  if (person) {
    const myParts = await prisma.conferenceParticipant.findMany({
      where: { studentId: person.id, conferenceId: { in: conferences.map((c) => c.id) } },
      select: {
        id: true,
        conferenceId: true,
        seatCode: true,
        delegateRole: true,
        status: true,
        checkedInAt: true,
        positionSnapshot: true,
        departmentSnapshot: true,
      },
    });
    for (const mp of myParts) myPartMap.set(mp.conferenceId, mp);
  }

  // Show conferences that are OPEN, or where this person is explicitly listed as a participant
  const visible = conferences
    .filter((c) => c.status === 'OPEN' || myPartMap.has(c.id))
    .map((c) => ({
      id: c.id,
      code: c.code,
      name: c.name,
      description: c.description,
      eventDate: c.eventDate,
      startTime: c.startTime,
      endTime: c.endTime,
      location: c.location,
      status: c.status,
      totalParticipants: c._count.participants,
      myParticipant: myPartMap.get(c.id) || null,
    }));

  res.json({
    success: true,
    person: person
      ? {
          id: person.id,
          code: person.studentNo,
          fullName: person.fullName,
          department: person.department,
          position: person.position,
          personType: person.personType,
        }
      : null,
    data: visible,
  });
});

router.post('/:id/self-check-in', requireAccount, async (req: Request, res: Response) => {
  const confId = String(req.params.id || '');
  const person = await resolveCurrentStudentForAccount(req.admin!);
  if (!person) {
    res.status(400).json({ success: false, message: 'Tài khoản của bạn chưa liên kết với hồ sơ cán bộ/sinh viên' });
    return;
  }

  const conference = await prisma.conference.findUnique({ where: { id: confId } });
  if (!conference) {
    res.status(404).json({ success: false, message: 'Không tìm thấy Hội nghị' });
    return;
  }
  if (conference.status !== 'OPEN') {
    res.status(400).json({ success: false, message: 'Hội nghị chưa mở hoặc đã kết thúc điểm danh' });
    return;
  }

  let participant = await prisma.conferenceParticipant.findUnique({
    where: { conferenceId_studentId: { conferenceId: confId, studentId: person.id } },
  });

  if (!participant) {
    participant = await prisma.conferenceParticipant.create({
      data: {
        conferenceId: confId,
        studentId: person.id,
        employeeCodeSnapshot: person.studentNo,
        fullNameSnapshot: person.fullName,
        departmentSnapshot: person.department,
        positionSnapshot: person.personType === 'CAN_BO' || person.personType === 'GIANG_VIEN_CBNV' ? person.position : null,
        delegateRole: 'DELEGATE',
        status: 'REGISTERED',
      },
    });
  }

  const result = await ConferenceService.checkIn(confId, participant.id, 'MANUAL', null, null);
  if (!result.success && result.status !== 'DUPLICATE') {
    res.status(400).json(result);
    return;
  }
  res.json({
    ...result,
    participant: {
      id: participant.id,
      seatCode: participant.seatCode,
      delegateRole: participant.delegateRole,
      checkedInAt: (result as any).checkedInAt || participant.checkedInAt,
    },
  });
});

// =========================================================================
// AUTHENTICATED CONFERENCE CRUD & MANAGEMENT
// =========================================================================

router.get('/', requireConferenceScanner, async (_req: Request, res: Response) => {
  res.json({ success: true, data: await ConferenceService.list() });
});

router.post('/', requireConferenceManager, async (req: Request, res: Response) => {
  const { code, name, description, eventDate, startTime, endTime, location, status, settings, seatMapConfig } = req.body || {};
  if (typeof code !== 'string' || !code.trim() || typeof name !== 'string' || !name.trim()) {
    res.status(400).json({ success: false, message: 'Mã và tên Hội nghị là bắt buộc' });
    return;
  }
  const normalizedStatus =
    typeof status === 'string' && ['DRAFT', 'OPEN', 'CLOSED', 'ARCHIVED'].includes(status.toUpperCase())
      ? (status.toUpperCase() as ConferenceStatus)
      : undefined;
  try {
    const conference = await ConferenceService.create(
      {
        code: code.trim(),
        name: name.trim(),
        description,
        eventDate,
        startTime,
        endTime,
        location,
        status: normalizedStatus,
        settings,
        seatMapConfig,
      },
      req.admin!.id
    );
    res.status(201).json({ success: true, data: conference });
  } catch (err: any) {
    if (err?.httpStatus) return handleKnownError(res, err);
    throw err;
  }
});

router.patch('/:id', requireConferenceManager, async (req: Request, res: Response) => {
  const { code, name, description, eventDate, startTime, endTime, location, status, settings, seatMapConfig } = req.body || {};
  const normalizedStatus =
    typeof status === 'string' && ['DRAFT', 'OPEN', 'CLOSED', 'ARCHIVED'].includes(status.toUpperCase())
      ? (status.toUpperCase() as ConferenceStatus)
      : undefined;
  try {
    const updated = await ConferenceService.update(
      String(req.params.id),
      { code, name, description, eventDate, startTime, endTime, location, status: normalizedStatus, settings, seatMapConfig },
      req.admin!.id
    );
    if (!updated) {
      res.status(404).json({ success: false, message: 'Không tìm thấy Hội nghị' });
      return;
    }
    res.json({ success: true, message: 'Đã cập nhật Hội nghị', data: updated });
  } catch (err: any) {
    if (err?.httpStatus) return handleKnownError(res, err);
    throw err;
  }
});

router.post('/:id/clone', requireConferenceManager, async (req: Request, res: Response) => {
  const { code, name, eventDate, copyParticipants, copySeats } = req.body || {};
  if (typeof code !== 'string' || !code.trim() || typeof name !== 'string' || !name.trim()) {
    res.status(400).json({ success: false, message: 'Vui lòng nhập Mã và Tên cho Hội nghị mới' });
    return;
  }
  try {
    const result = await ConferenceService.clone(
      String(req.params.id),
      {
        code: code.trim(),
        name: name.trim(),
        eventDate: typeof eventDate === 'string' ? eventDate : undefined,
        copyParticipants: Boolean(copyParticipants),
        copySeats: Boolean(copySeats),
      },
      req.admin!.id
    );
    if (!result) {
      res.status(404).json({ success: false, message: 'Không tìm thấy Hội nghị gốc' });
      return;
    }
    res.status(201).json({
      success: true,
      message: `Đã nhân bản Hội nghị${result.copiedParticipants ? ` (${result.copiedParticipants} đại biểu)` : ''}`,
      data: result,
    });
  } catch (err: any) {
    if (err?.httpStatus) return handleKnownError(res, err);
    throw err;
  }
});

router.put('/:id/seat-map', requireConferenceManager, async (req: Request, res: Response) => {
  const seatMapConfig = req.body?.seatMapConfig ?? null;
  if (seatMapConfig !== null) {
    if (typeof seatMapConfig !== 'object' || !Array.isArray((seatMapConfig as any).sections)) {
      res.status(400).json({ success: false, message: 'Cấu hình sơ đồ ghế không hợp lệ (cần mảng sections)' });
      return;
    }
  }
  const updated = await ConferenceService.updateSeatMap(String(req.params.id), seatMapConfig, req.admin!.id);
  if (!updated) {
    res.status(404).json({ success: false, message: 'Không tìm thấy Hội nghị' });
    return;
  }
  res.json({ success: true, message: 'Đã lưu cấu hình sơ đồ hội trường', data: updated });
});

router.post('/:id/live-token', requireConferenceManager, async (req: Request, res: Response) => {
  const token = await ConferenceService.generateLiveDisplayToken(String(req.params.id), req.admin!.id);
  if (!token) {
    res.status(404).json({ success: false, message: 'Không tìm thấy Hội nghị' });
    return;
  }
  res.json({ success: true, message: 'Đã tạo liên kết trình chiếu Màn hình Live', data: { liveDisplayToken: token } });
});

router.delete('/:id/live-token', requireConferenceManager, async (req: Request, res: Response) => {
  const ok = await ConferenceService.revokeLiveDisplayToken(String(req.params.id), req.admin!.id);
  if (!ok) {
    res.status(404).json({ success: false, message: 'Không tìm thấy Hội nghị' });
    return;
  }
  res.json({ success: true, message: 'Đã thu hồi liên kết trình chiếu Live' });
});

router.patch('/:id/status', requireConferenceManager, async (req: Request, res: Response) => {
  const status = String(req.body?.status || '').toUpperCase() as ConferenceStatus;
  if (!['DRAFT', 'OPEN', 'CLOSED', 'ARCHIVED'].includes(status)) {
    res.status(400).json({ success: false, message: 'Trạng thái Hội nghị không hợp lệ' });
    return;
  }
  const conference = await ConferenceService.updateStatus(String(req.params.id), status, req.admin!.id);
  res.json({ success: true, data: conference });
});

router.delete('/:id', requireConferenceManager, async (req: Request, res: Response) => {
  const deleted = await ConferenceService.remove(String(req.params.id), req.admin!.id);
  if (!deleted) {
    res.status(404).json({ success: false, message: 'Không tìm thấy Hội nghị' });
    return;
  }
  res.json({ success: true, message: 'Đã xóa Hội nghị', data: deleted });
});

router.get('/:id/import-template', requireConferenceManager, async (_req: Request, res: Response) => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Danh sach dai bieu');
  const headers = [
    'STT',
    'Đối tượng',
    'Vai trò (VIP/Đại biểu)',
    'Mã CBNV / MSSV',
    'Họ và tên',
    'Đơn vị / Khoa / Phòng ban',
    'Chức danh / Khóa',
    'Vị trí ngồi',
    'Thành tích / Ghi chú',
  ];
  sheet.addRow(headers);
  sheet.addRow([
    1,
    'Cán bộ / GV',
    'VIP',
    'K189',
    'Hồ Minh Trường',
    'Khoa Giáo dục Thể chất',
    'Phó Bí thư Đoàn khoa Giáo dục Thể chất',
    'A01',
    'Bằng khen Ban Chấp hành Hội SV TP.HCM | ĐÃ CÓ THÀNH TÍCH XUẤT SẮC TRONG CÔNG TÁC HỘI NĂM HỌC 2024-2025; Giấy khen Hiệu trưởng Trường ĐH Sư phạm TP.HCM | ĐÃ CÓ THÀNH TÍCH XUẤT SẮC TIÊU BIỂU TRONG HOẠT ĐỘNG TÌNH NGUYỆN',
  ]);
  sheet.addRow([2, 'Sinh viên', 'Đại biểu', '52.01.104.040', 'Trương Minh Khiêm', 'Công nghệ Thông tin', 'Sinh viên', 'B01', '']);
  sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A5F' } };
  for (const colIdx of [4, 8]) sheet.getColumn(colIdx).numFmt = '@';
  sheet.columns.forEach((column) => {
    column.width = 22;
  });
  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="mau-import-hoi-nghi.xlsx"');
  res.send(buffer);
});

router.post('/:id/import', requireConferenceManager, upload.single('file'), async (req: Request, res: Response) => {
  if (!req.file) {
    res.status(400).json({ success: false, message: 'Vui lòng chọn file Excel (.xlsx)' });
    return;
  }
  const dryRun = req.body?.dryRun === true || req.body?.dryRun === 'true';
  try {
    const summary = await ConferenceService.importParticipants(String(req.params.id), req.file.buffer, {
      dryRun,
      adminId: req.admin!.id,
      fileName: req.file.originalname,
    });
    res.json({ success: true, dryRun, summary });
  } catch (err: any) {
    handleKnownError(res, err);
  }
});

router.get('/:id/live', requireConferenceScanner, async (req: Request, res: Response) => {
  const board = await ConferenceService.liveBoard(String(req.params.id));
  if (!board) {
    res.status(404).json({ success: false, message: 'Không tìm thấy Hội nghị' });
    return;
  }
  res.json({ success: true, data: board });
});

router.get('/:id/analytics', requireConferenceScanner, async (req: Request, res: Response) => {
  const data = await ConferenceService.analytics(String(req.params.id));
  if (!data) {
    res.status(404).json({ success: false, message: 'Không tìm thấy Hội nghị' });
    return;
  }
  res.json({ success: true, data });
});

router.get('/:id', requireConferenceScanner, async (req: Request, res: Response) => {
  const isManager = Boolean(req.admin && !req.admin.isDelegatedStudent && req.admin.role.toUpperCase() !== 'SINH_VIEN');
  const conference = await ConferenceService.get(String(req.params.id), isManager);
  if (!conference) {
    res.status(404).json({ success: false, message: 'Không tìm thấy Hội nghị' });
    return;
  }
  res.json({ success: true, data: conference });
});

router.get('/:id/participants', requireConferenceScanner, async (req: Request, res: Response) => {
  const data = await ConferenceService.participants(String(req.params.id), String(req.query.search || ''), {
    status: String(req.query.status || ''),
    department: String(req.query.department || ''),
    personType: String(req.query.personType || ''),
    delegateRole: String(req.query.delegateRole || ''),
    materials: String(req.query.materials || ''),
  });
  res.json({ success: true, data });
});

router.get('/:id/candidates', requireConferenceScanner, async (req: Request, res: Response) => {
  const data = await ConferenceService.candidates(String(req.params.id), {
    search: String(req.query.search || ''),
    personType: String(req.query.personType || 'ALL'),
    department: String(req.query.department || ''),
    cohort: String(req.query.cohort || ''),
    limit: Number(req.query.limit || 50),
  });
  res.json({ success: true, data });
});

router.post('/:id/participants', requireConferenceScanner, async (req: Request, res: Response) => {
  try {
    const result = await ConferenceService.addParticipants(String(req.params.id), req.body || {}, req.admin?.id || 'device');
    res.status(201).json({
      success: true,
      message: result.added > 0 ? `Đã thêm ${result.added} đại biểu vào Hội nghị` : 'Tất cả đại biểu đã có trong danh sách Hội nghị',
      data: result,
    });
  } catch (err: any) {
    if (err?.httpStatus) return handleKnownError(res, err);
    throw err;
  }
});

router.post('/:id/participants/bulk-check-in', requireConferenceManager, async (req: Request, res: Response) => {
  const participantIds = Array.isArray(req.body?.participantIds) ? req.body.participantIds.map(String) : [];
  if (!participantIds.length) {
    res.status(400).json({ success: false, message: 'Chưa chọn đại biểu để điểm danh' });
    return;
  }
  try {
    const result = await ConferenceService.bulkCheckIn(String(req.params.id), participantIds, req.admin!.id);
    res.json({
      success: true,
      message: `Đã điểm danh ${result.checkedIn} đại biểu${result.alreadyChecked ? ` (${result.alreadyChecked} đã điểm danh trước đó)` : ''}`,
      data: result,
    });
  } catch (err: any) {
    if (err?.httpStatus) return handleKnownError(res, err);
    throw err;
  }
});

router.post('/:id/participants/bulk-update', requireConferenceManager, async (req: Request, res: Response) => {
  const participantIds = Array.isArray(req.body?.participantIds) ? req.body.participantIds.map(String) : [];
  if (!participantIds.length) {
    res.status(400).json({ success: false, message: 'Chưa chọn đại biểu để cập nhật' });
    return;
  }
  const result = await ConferenceService.bulkUpdateParticipants(
    String(req.params.id),
    participantIds,
    {
      delegateRole: req.body?.delegateRole,
      status: req.body?.status,
      materialsReceived: req.body?.materialsReceived,
      cancelCheckIn: Boolean(req.body?.cancelCheckIn),
    },
    req.admin!.id
  );
  res.json({ success: true, message: `Đã cập nhật ${result.updated} đại biểu`, data: result });
});

router.post('/:id/participants/bulk-remove', requireConferenceManager, async (req: Request, res: Response) => {
  const participantIds = Array.isArray(req.body?.participantIds) ? req.body.participantIds.map(String) : [];
  if (!participantIds.length) {
    res.status(400).json({ success: false, message: 'Chưa chọn đại biểu để xóa' });
    return;
  }
  const result = await ConferenceService.bulkRemoveParticipants(String(req.params.id), participantIds, req.admin!.id);
  res.json({ success: true, message: `Đã xóa ${result.removed} đại biểu khỏi Hội nghị`, data: result });
});

router.post('/:id/seats/swap', requireConferenceManager, async (req: Request, res: Response) => {
  const a = typeof req.body?.participantIdA === 'string' ? req.body.participantIdA : '';
  const b = typeof req.body?.participantIdB === 'string' ? req.body.participantIdB : '';
  if (!a || !b || a === b) {
    res.status(400).json({ success: false, message: 'Vui lòng chọn 2 đại biểu khác nhau để hoán đổi ghế' });
    return;
  }
  const result = await ConferenceService.swapSeats(String(req.params.id), a, b, req.admin!.id);
  if (!result) {
    res.status(404).json({ success: false, message: 'Không tìm thấy đại biểu trong Hội nghị' });
    return;
  }
  res.json({ success: true, message: 'Đã hoán đổi vị trí ghế thành công', data: result });
});

router.patch('/:id/participants/:participantId', requireConferenceScanner, async (req: Request, res: Response) => {
  try {
    const updated = await ConferenceService.updateParticipant(
      String(req.params.id),
      String(req.params.participantId),
      req.body || {},
      req.admin?.id || 'device'
    );
    if (!updated) {
      res.status(404).json({ success: false, message: 'Không tìm thấy đại biểu trong Hội nghị' });
      return;
    }
    res.json({ success: true, message: 'Đã cập nhật thông tin đại biểu', data: updated });
  } catch (err: any) {
    if (err?.httpStatus) return handleKnownError(res, err);
    throw err;
  }
});

router.post(
  '/:id/honor-background',
  requireConferenceManager,
  uploadPhoto.single('photo'),
  async (req: Request, res: Response) => {
    if (!req.file?.buffer) {
      res.status(400).json({ success: false, message: 'Vui lòng chọn tệp ảnh nền (JPG, PNG, WEBP, tối đa 50MB)' });
      return;
    }
    const detected = detectImageExt(req.file.buffer);
    if (!detected) {
      res.status(400).json({ success: false, message: 'Định dạng ảnh nền không hợp lệ (chỉ hỗ trợ JPG, PNG, WEBP)' });
      return;
    }
    const confId = String(req.params.id);
    const dir = path.join(CONF_PHOTOS_DIR, confId);
    fs.mkdirSync(dir, { recursive: true });
    for (const oldExt of ['jpg', 'jpeg', 'png', 'webp']) {
      const oldPath = path.join(dir, `honor-bg.${oldExt}`);
      if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    }
    const fileName = `honor-bg.${detected.ext}`;
    fs.writeFileSync(path.join(dir, fileName), req.file.buffer);
    const honorBackgroundUrl = `/api/conferences/photos/${confId}/${fileName}?v=${Date.now()}`;
    const updated = await ConferenceService.update(confId, { settings: { honorBackgroundUrl } }, req.admin!.id);
    if (!updated) {
      res.status(404).json({ success: false, message: 'Không tìm thấy Hội nghị' });
      return;
    }
    res.json({ success: true, message: 'Đã cập nhật ảnh nền Tuyên dương', data: { honorBackgroundUrl } });
  }
);

router.delete('/:id/honor-background', requireConferenceManager, async (req: Request, res: Response) => {
  const confId = String(req.params.id);
  const dir = path.join(CONF_PHOTOS_DIR, confId);
  for (const oldExt of ['jpg', 'jpeg', 'png', 'webp']) {
    const oldPath = path.join(dir, `honor-bg.${oldExt}`);
    if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
  }
  const updated = await ConferenceService.update(confId, { settings: { honorBackgroundUrl: null } }, req.admin!.id);
  if (!updated) {
    res.status(404).json({ success: false, message: 'Không tìm thấy Hội nghị' });
    return;
  }
  res.json({ success: true, message: 'Đã khôi phục nền Tuyên dương mặc định' });
});

router.post(
  '/:id/badge-background',
  requireConferenceManager,
  uploadPhoto.single('photo'),
  async (req: Request, res: Response) => {
    if (!req.file?.buffer) {
      res.status(400).json({ success: false, message: 'Vui lòng chọn tệp ảnh nền thẻ (JPG, PNG, WEBP, tối đa 50MB)' });
      return;
    }
    const detected = detectImageExt(req.file.buffer);
    if (!detected) {
      res.status(400).json({ success: false, message: 'Định dạng ảnh không hợp lệ (chỉ hỗ trợ JPG, PNG, WEBP)' });
      return;
    }
    const confId = String(req.params.id);
    const conf = await prisma.conference.findUnique({ where: { id: confId }, select: { id: true, settings: true } });
    if (!conf) {
      res.status(404).json({ success: false, message: 'Không tìm thấy Hội nghị' });
      return;
    }
    const dir = path.join(CONF_PHOTOS_DIR, confId);
    fs.mkdirSync(dir, { recursive: true });
    for (const oldExt of ['jpg', 'jpeg', 'png', 'webp']) {
      const oldPath = path.join(dir, `badge-bg.${oldExt}`);
      if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    }
    const fileName = `badge-bg.${detected.ext}`;
    fs.writeFileSync(path.join(dir, fileName), req.file.buffer);
    const badgeBackgroundUrl = `/api/conferences/photos/${confId}/${fileName}?v=${Date.now()}`;
    res.json({ success: true, message: 'Đã tải lên ảnh nền Thẻ đại biểu', data: { badgeBackgroundUrl } });
  }
);

router.delete('/:id/badge-background', requireConferenceManager, async (req: Request, res: Response) => {
  const confId = String(req.params.id);
  const dir = path.join(CONF_PHOTOS_DIR, confId);
  for (const oldExt of ['jpg', 'jpeg', 'png', 'webp']) {
    const oldPath = path.join(dir, `badge-bg.${oldExt}`);
    if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
  }
  res.json({ success: true, message: 'Đã xóa ảnh nền thẻ riêng' });
});

router.post(
  '/:id/badge-logo',
  requireConferenceManager,
  uploadPhoto.single('photo'),
  async (req: Request, res: Response) => {
    if (!req.file?.buffer) {
      res.status(400).json({ success: false, message: 'Vui lòng chọn tệp logo (PNG, JPG, WEBP, tối đa 50MB)' });
      return;
    }
    const detected = detectImageExt(req.file.buffer);
    if (!detected) {
      res.status(400).json({ success: false, message: 'Định dạng logo không hợp lệ (chỉ hỗ trợ PNG, JPG, WEBP)' });
      return;
    }
    const confId = String(req.params.id);
    const conf = await prisma.conference.findUnique({ where: { id: confId }, select: { id: true } });
    if (!conf) {
      res.status(404).json({ success: false, message: 'Không tìm thấy Hội nghị' });
      return;
    }
    const dir = path.join(CONF_PHOTOS_DIR, confId);
    fs.mkdirSync(dir, { recursive: true });
    const fileName = `badge-logo-${Date.now()}.${detected.ext}`;
    fs.writeFileSync(path.join(dir, fileName), req.file.buffer);
    const logoUrl = `/api/conferences/photos/${confId}/${fileName}`;
    res.json({ success: true, message: 'Đã tải lên logo phụ cho thẻ đại biểu', data: { logoUrl, fileName } });
  }
);

router.delete('/:id/badge-logo', requireConferenceManager, async (req: Request, res: Response) => {
  const confId = String(req.params.id);
  const rawUrl = String(req.query.url || req.body?.url || '');
  const baseName = path.posix.basename(rawUrl.split('?')[0]);
  if (!/^(badge|portal)-logo-\d+\.(jpg|jpeg|png|webp)$/.test(baseName)) {
    res.status(400).json({ success: false, message: 'Tên tệp logo không hợp lệ' });
    return;
  }
  const target = path.join(CONF_PHOTOS_DIR, confId, baseName);
  if (fs.existsSync(target)) fs.unlinkSync(target);
  res.json({ success: true, message: 'Đã xóa logo phụ' });
});

router.post(
  '/:id/portal-background',
  requireConferenceManager,
  uploadPhoto.single('photo'),
  async (req: Request, res: Response) => {
    if (!req.file?.buffer) {
      res.status(400).json({ success: false, message: 'Vui lòng chọn tệp ảnh nền Cổng tra cứu (JPG, PNG, WEBP, tối đa 50MB)' });
      return;
    }
    const detected = detectImageExt(req.file.buffer);
    if (!detected) {
      res.status(400).json({ success: false, message: 'Định dạng ảnh không hợp lệ (chỉ hỗ trợ JPG, PNG, WEBP)' });
      return;
    }
    const confId = String(req.params.id);
    const conf = await prisma.conference.findUnique({ where: { id: confId }, select: { id: true } });
    if (!conf) {
      res.status(404).json({ success: false, message: 'Không tìm thấy Hội nghị' });
      return;
    }
    const dir = path.join(CONF_PHOTOS_DIR, confId);
    fs.mkdirSync(dir, { recursive: true });
    for (const oldExt of ['jpg', 'jpeg', 'png', 'webp']) {
      const oldPath = path.join(dir, `portal-bg.${oldExt}`);
      if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    }
    const fileName = `portal-bg.${detected.ext}`;
    fs.writeFileSync(path.join(dir, fileName), req.file.buffer);
    const portalBackgroundUrl = `/api/conferences/photos/${confId}/${fileName}?v=${Date.now()}`;
    res.json({ success: true, message: 'Đã tải ảnh nền riêng cho Cổng tra cứu', data: { portalBackgroundUrl } });
  }
);

router.delete('/:id/portal-background', requireConferenceManager, async (req: Request, res: Response) => {
  const confId = String(req.params.id);
  const dir = path.join(CONF_PHOTOS_DIR, confId);
  for (const oldExt of ['jpg', 'jpeg', 'png', 'webp']) {
    const oldPath = path.join(dir, `portal-bg.${oldExt}`);
    if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
  }
  res.json({ success: true, message: 'Đã xóa ảnh nền riêng của Cổng tra cứu' });
});

router.post(
  '/:id/portal-logo',
  requireConferenceManager,
  uploadPhoto.single('photo'),
  async (req: Request, res: Response) => {
    if (!req.file?.buffer) {
      res.status(400).json({ success: false, message: 'Vui lòng chọn tệp logo (PNG, JPG, WEBP, tối đa 50MB)' });
      return;
    }
    const detected = detectImageExt(req.file.buffer);
    if (!detected) {
      res.status(400).json({ success: false, message: 'Định dạng logo không hợp lệ (chỉ hỗ trợ PNG, JPG, WEBP)' });
      return;
    }
    const confId = String(req.params.id);
    const conf = await prisma.conference.findUnique({ where: { id: confId }, select: { id: true } });
    if (!conf) {
      res.status(404).json({ success: false, message: 'Không tìm thấy Hội nghị' });
      return;
    }
    const dir = path.join(CONF_PHOTOS_DIR, confId);
    fs.mkdirSync(dir, { recursive: true });
    const fileName = `portal-logo-${Date.now()}.${detected.ext}`;
    fs.writeFileSync(path.join(dir, fileName), req.file.buffer);
    const logoUrl = `/api/conferences/photos/${confId}/${fileName}`;
    res.json({ success: true, message: 'Đã tải lên logo đơn vị cho Cổng tra cứu', data: { logoUrl, fileName } });
  }
);

router.delete('/:id/portal-logo', requireConferenceManager, async (req: Request, res: Response) => {
  const confId = String(req.params.id);
  const rawUrl = String(req.query.url || req.body?.url || '');
  const baseName = path.posix.basename(rawUrl.split('?')[0]);
  if (!/^(badge|portal)-logo-\d+\.(jpg|jpeg|png|webp)$/.test(baseName)) {
    res.status(400).json({ success: false, message: 'Tên tệp logo không hợp lệ' });
    return;
  }
  const target = path.join(CONF_PHOTOS_DIR, confId, baseName);
  if (fs.existsSync(target)) fs.unlinkSync(target);
  res.json({ success: true, message: 'Đã xóa logo phụ' });
});

router.post(
  '/:id/participants/photos/bulk',
  requireConferenceManager,
  uploadBulkPhotos.array('photos', 100),
  async (req: Request, res: Response) => {
    const rawFiles = (req.files as Express.Multer.File[] | undefined) || [];
    if (rawFiles.length === 0) {
      res.status(400).json({ success: false, message: 'Vui lòng chọn ít nhất 1 tệp ảnh (JPG, PNG, WEBP) hoặc tệp .ZIP chứa ảnh' });
      return;
    }

    // Expand any uploaded .zip archives into flat image entries (skipping __MACOSX, directories & hidden files)
    const expandedEntries: Array<{ originalname: string; buffer: Buffer }> = [];
    const zipErrors: string[] = [];
    for (const f of rawFiles) {
      if (!f.buffer) continue;
      if (isZipBuffer(f.buffer, f.originalname)) {
        try {
          const zip = await JSZip.loadAsync(f.buffer);
          const entryNames = Object.keys(zip.files);
          for (const entryPath of entryNames) {
            if (expandedEntries.length >= MAX_ZIP_IMAGE_ENTRIES) {
              zipErrors.push(`Đã đạt giới hạn tối đa ${MAX_ZIP_IMAGE_ENTRIES} ảnh trong một lần tải ZIP`);
              break;
            }
            const entry = zip.files[entryPath];
            if (!entry || entry.dir) continue;
            const normalizedPath = entryPath.replace(/\\/g, '/');
            if (normalizedPath.startsWith('__MACOSX/') || normalizedPath.includes('/__MACOSX/')) continue;
            const baseName = path.posix.basename(normalizedPath);
            if (!baseName || baseName.startsWith('.') || baseName.startsWith('._')) continue;
            if (!/\.(jpg|jpeg|png|webp)$/i.test(baseName)) continue;
            const buf = await entry.async('nodebuffer');
            expandedEntries.push({ originalname: baseName.normalize('NFC'), buffer: buf });
          }
        } catch {
          zipErrors.push(`${decodeEntryName(f.originalname)} (file ZIP không hợp lệ hoặc bị hỏng)`);
        }
      } else {
        expandedEntries.push({ originalname: decodeEntryName(f.originalname || ''), buffer: f.buffer });
      }
    }

    if (expandedEntries.length === 0) {
      res.status(400).json({
        success: false,
        message: zipErrors[0] || 'Không tìm thấy tệp ảnh hợp lệ nào (JPG, PNG, WEBP) trong gói tải lên',
      });
      return;
    }
    const confId = String(req.params.id);
    const participants = await prisma.conferenceParticipant.findMany({
      where: { conferenceId: confId },
      select: {
        id: true,
        employeeCodeSnapshot: true,
        fullNameSnapshot: true,
        seatCode: true,
        student: {
          select: {
            studentNo: true,
            studentNoNormalized: true,
            cardNumber: true,
            fullName: true,
          },
        },
      },
    });
    if (participants.length === 0) {
      res.status(400).json({ success: false, message: 'Hội nghị chưa có đại biểu nào để gắn ảnh' });
      return;
    }

    const byCode = new Map<string, string>();
    const byCard = new Map<string, string>();
    const bySeat = new Map<string, string>();
    const byName = new Map<string, string>();
    const nameCounts = new Map<string, number>();

    const canonSeat = (raw?: string | null) => {
      const clean = String(raw || '').trim().toUpperCase();
      const m = clean.match(/^([A-Z]+)[.\-\s]?0*(\d+)$/);
      return m ? `${m[1]}${Number(m[2])}` : clean;
    };

    for (const p of participants) {
      const code1 = normalizeStudentNo(p.employeeCodeSnapshot || '');
      const code2 = p.student.studentNoNormalized || '';
      if (code1) byCode.set(code1, p.id);
      if (code2) byCode.set(code2, p.id);
      // Also allow numeric code without leading zeros for staff (e.g. 525 vs 0525)
      const digits = (code1 || code2).replace(/^K0*|^0+/, '');
      if (digits && !byCode.has(`NUM:${digits}`)) byCode.set(`NUM:${digits}`, p.id);

      const card = (p.student.cardNumber || '').replace(/[^0-9]/g, '');
      if (card) byCard.set(card, p.id);

      if (p.seatCode) {
        const sc = canonSeat(p.seatCode);
        if (sc) bySeat.set(sc, p.id);
      }

      for (const rawName of [p.fullNameSnapshot, p.student.fullName]) {
        const nm = normalizeVietnamese(rawName || '');
        if (!nm) continue;
        nameCounts.set(nm, (nameCounts.get(nm) || 0) + 1);
        byName.set(nm, p.id);
      }
    }

    const kind: 'photo' | 'honor' =
      String(req.query.kind || req.body?.kind || '').toLowerCase() === 'honor' ? 'honor' : 'photo';
    const baseDir = kind === 'honor' ? CONF_HONOR_PHOTOS_DIR : CONF_PHOTOS_DIR;
    const urlSegment = kind === 'honor' ? 'honor-photos' : 'photos';
    const dir = path.join(baseDir, confId);
    fs.mkdirSync(dir, { recursive: true });
    const nowTs = Date.now();
    const updates: Array<{ participantId: string; photoUrl: string }> = [];
    const unmatchedFiles: string[] = [...zipErrors];
    let invalid = 0;

    for (const file of expandedEntries) {
      if (file.buffer.length > MAX_SINGLE_IMAGE_BYTES) {
        invalid++;
        unmatchedFiles.push(`${file.originalname} (vượt quá 50MB)`);
        continue;
      }
      const detected = file.buffer ? detectImageExt(file.buffer) : null;
      if (!detected) {
        invalid++;
        unmatchedFiles.push(`${file.originalname} (không phải ảnh hợp lệ)`);
        continue;
      }
      const origName = file.originalname || '';
      const stem = origName.replace(/\.[^.]+$/, '').trim();
      const normCode = normalizeStudentNo(stem);
      const trailingCardMatch = stem.match(/^(.*)-(\d{6,})$/);
      const trailingCard = trailingCardMatch ? trailingCardMatch[2] : /^\d{10,}$/.test(stem) ? stem : '';
      const namePrefix = trailingCardMatch ? trailingCardMatch[1].trim() : stem;

      let matchedPid: string | undefined;
      // 1. Card number match
      if (trailingCard) matchedPid = byCard.get(trailingCard);
      // 2. Exact code match (MSSV / Mã CB)
      if (!matchedPid && normCode) {
        matchedPid = byCode.get(normCode);
        if (!matchedPid) {
          const digits = normCode.replace(/^K0*|^0+/, '');
          if (digits) matchedPid = byCode.get(`NUM:${digits}`);
        }
      }
      // 3. Seat code match (e.g. A01.jpg -> A1)
      if (!matchedPid) {
        const sc = canonSeat(stem);
        if (sc) matchedPid = bySeat.get(sc);
      }
      // 4. Unique normalized full name match
      if (!matchedPid) {
        const nm = normalizeVietnamese(namePrefix);
        if (nm && (nameCounts.get(nm) || 0) <= 2 && byName.has(nm)) {
          matchedPid = byName.get(nm);
        }
      }

      if (!matchedPid) {
        unmatchedFiles.push(origName);
        continue;
      }

      for (const oldExt of ['jpg', 'jpeg', 'png', 'webp']) {
        const oldPath = path.join(dir, `${matchedPid}.${oldExt}`);
        if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
      }
      const fileName = `${matchedPid}.${detected.ext}`;
      fs.writeFileSync(path.join(dir, fileName), file.buffer);
      updates.push({
        participantId: matchedPid,
        photoUrl: `/api/conferences/${urlSegment}/${confId}/${fileName}?v=${nowTs}`,
      });
    }

    if (updates.length > 0) {
      await ConferenceService.bulkSetParticipantPhotos(confId, updates, req.admin!.id, kind);
    }

    res.json({
      success: true,
      message: `Đã gắn thành công ${updates.length}/${expandedEntries.length} ${kind === 'honor' ? 'ảnh tuyên dương' : 'ảnh đại biểu'}`,
      summary: {
        totalFiles: expandedEntries.length,
        matched: updates.length,
        unmatched: unmatchedFiles.length,
        invalid,
        unmatchedFiles: unmatchedFiles.slice(0, 50),
      },
    });
  }
);

router.post(
  '/:id/participants/:participantId/photo',
  requireConferenceManager,
  uploadPhoto.single('photo'),
  async (req: Request, res: Response) => {
    if (!req.file?.buffer) {
      res.status(400).json({ success: false, message: 'Vui lòng chọn tệp ảnh (JPG, PNG, WEBP, tối đa 50MB)' });
      return;
    }
    const detected = detectImageExt(req.file.buffer);
    if (!detected) {
      res.status(400).json({ success: false, message: 'Định dạng ảnh không hợp lệ (chỉ hỗ trợ JPG, PNG, WEBP)' });
      return;
    }
    const confId = String(req.params.id);
    const participantId = String(req.params.participantId);
    const dir = path.join(CONF_PHOTOS_DIR, confId);
    fs.mkdirSync(dir, { recursive: true });
    // Remove older extensions if any
    for (const oldExt of ['jpg', 'jpeg', 'png', 'webp']) {
      const oldPath = path.join(dir, `${participantId}.${oldExt}`);
      if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    }
    const fileName = `${participantId}.${detected.ext}`;
    fs.writeFileSync(path.join(dir, fileName), req.file.buffer);
    const photoUrl = `/api/conferences/photos/${confId}/${fileName}?v=${Date.now()}`;
    const updated = await ConferenceService.setParticipantPhoto(confId, participantId, photoUrl, req.admin!.id);
    if (!updated) {
      res.status(404).json({ success: false, message: 'Không tìm thấy đại biểu trong Hội nghị' });
      return;
    }
    res.json({ success: true, message: 'Đã cập nhật ảnh đại biểu cho Hội nghị', data: updated });
  }
);

router.delete('/:id/participants/:participantId/photo', requireConferenceManager, async (req: Request, res: Response) => {
  const confId = String(req.params.id);
  const participantId = String(req.params.participantId);
  const dir = path.join(CONF_PHOTOS_DIR, confId);
  for (const oldExt of ['jpg', 'jpeg', 'png', 'webp']) {
    const oldPath = path.join(dir, `${participantId}.${oldExt}`);
    if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
  }
  const updated = await ConferenceService.setParticipantPhoto(confId, participantId, null, req.admin!.id, 'photo');
  if (!updated) {
    res.status(404).json({ success: false, message: 'Không tìm thấy đại biểu trong Hội nghị' });
    return;
  }
  res.json({ success: true, message: 'Đã xóa ảnh đại biểu', data: updated });
});

router.post(
  '/:id/participants/:participantId/honor-photo',
  requireConferenceManager,
  uploadPhoto.single('photo'),
  async (req: Request, res: Response) => {
    if (!req.file?.buffer) {
      res.status(400).json({ success: false, message: 'Vui lòng chọn tệp ảnh tuyên dương (JPG, PNG, WEBP, tối đa 50MB)' });
      return;
    }
    const detected = detectImageExt(req.file.buffer);
    if (!detected) {
      res.status(400).json({ success: false, message: 'Định dạng ảnh không hợp lệ (chỉ hỗ trợ JPG, PNG, WEBP)' });
      return;
    }
    const confId = String(req.params.id);
    const participantId = String(req.params.participantId);
    const dir = path.join(CONF_HONOR_PHOTOS_DIR, confId);
    fs.mkdirSync(dir, { recursive: true });
    for (const oldExt of ['jpg', 'jpeg', 'png', 'webp']) {
      const oldPath = path.join(dir, `${participantId}.${oldExt}`);
      if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    }
    const fileName = `${participantId}.${detected.ext}`;
    fs.writeFileSync(path.join(dir, fileName), req.file.buffer);
    const honorPhotoUrl = `/api/conferences/honor-photos/${confId}/${fileName}?v=${Date.now()}`;
    const updated = await ConferenceService.setParticipantPhoto(confId, participantId, honorPhotoUrl, req.admin!.id, 'honor');
    if (!updated) {
      res.status(404).json({ success: false, message: 'Không tìm thấy đại biểu trong Hội nghị' });
      return;
    }
    res.json({ success: true, message: 'Đã cập nhật ảnh tuyên dương cho đại biểu', data: updated });
  }
);

router.delete('/:id/participants/:participantId/honor-photo', requireConferenceManager, async (req: Request, res: Response) => {
  const confId = String(req.params.id);
  const participantId = String(req.params.participantId);
  const dir = path.join(CONF_HONOR_PHOTOS_DIR, confId);
  for (const oldExt of ['jpg', 'jpeg', 'png', 'webp']) {
    const oldPath = path.join(dir, `${participantId}.${oldExt}`);
    if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
  }
  const updated = await ConferenceService.setParticipantPhoto(confId, participantId, null, req.admin!.id, 'honor');
  if (!updated) {
    res.status(404).json({ success: false, message: 'Không tìm thấy đại biểu trong Hội nghị' });
    return;
  }
  res.json({ success: true, message: 'Đã xóa ảnh tuyên dương', data: updated });
});

router.delete('/:id/participants/:participantId', requireConferenceManager, async (req: Request, res: Response) => {
  const removed = await ConferenceService.removeParticipant(String(req.params.id), String(req.params.participantId), req.admin!.id);
  if (!removed) {
    res.status(404).json({ success: false, message: 'Không tìm thấy đại biểu trong Hội nghị' });
    return;
  }
  res.json({ success: true, message: 'Đã xóa đại biểu khỏi Hội nghị' });
});

router.post('/:id/participants/:participantId/check-in', requireConferenceScanner, async (req: Request, res: Response) => {
  const result = await ConferenceService.checkIn(
    String(req.params.id),
    String(req.params.participantId),
    'MANUAL',
    req.admin?.id || null,
    req.device?.id || null
  );
  if (
    result.status === 'CONFERENCE_NOT_FOUND' ||
    result.status === 'CONFERENCE_CLOSED' ||
    result.status === 'PERSON_NOT_REGISTERED_FOR_CONFERENCE'
  ) {
    res.status(400).json(result);
    return;
  }
  res.json(result);
});

router.post('/:id/participants/:participantId/spotlight', requireConferenceScanner, async (req: Request, res: Response) => {
  const payload = await ConferenceService.replaySpotlight(String(req.params.id), String(req.params.participantId));
  if (!payload) {
    res.status(404).json({ success: false, message: 'Không tìm thấy đại biểu trong Hội nghị' });
    return;
  }
  res.json({ success: true, message: 'Đã gửi hiệu ứng chào mừng lên Màn hình Live', data: payload });
});

router.patch('/:id/participants/:participantId/seat', requireConferenceScanner, async (req: Request, res: Response) => {
  try {
    const participant = await ConferenceService.updateSeat(
      String(req.params.id),
      String(req.params.participantId),
      typeof req.body?.seatCode === 'string' ? req.body.seatCode : null,
      req.admin?.id || 'device',
      {
        forceSwap: Boolean(req.body?.forceSwap),
        forceReplace: Boolean(req.body?.forceReplace),
      }
    );
    if (!participant) {
      res.status(404).json({ success: false, message: 'Không tìm thấy đại biểu' });
      return;
    }
    res.json({ success: true, data: participant });
  } catch (err: any) {
    if (err?.httpStatus) return handleKnownError(res, err);
    throw err;
  }
});

router.post('/:id/seats/bulk', requireConferenceManager, async (req: Request, res: Response) => {
  const assignments = Array.isArray(req.body?.assignments) ? req.body.assignments : null;
  if (!assignments) {
    res.status(400).json({ success: false, message: 'Danh sách gán ghế không hợp lệ' });
    return;
  }
  const result = await ConferenceService.bulkUpdateSeats(String(req.params.id), assignments, req.admin!.id);
  if (!result) {
    res.status(404).json({ success: false, message: 'Không tìm thấy Hội nghị' });
    return;
  }
  res.json({ success: true, message: `Đã cập nhật vị trí ngồi cho ${result.updatedCount} đại biểu`, data: result });
});

router.delete('/:id/participants/:participantId/check-in', requireConferenceScanner, async (req: Request, res: Response) => {
  const ok = await ConferenceService.cancelCheckIn(String(req.params.id), String(req.params.participantId), req.admin?.id || 'device');
  if (!ok) {
    res.status(404).json({ success: false, message: 'Không tìm thấy đại biểu' });
    return;
  }
  res.json({ success: true, status: 'CANCELLED', message: 'Đã hủy điểm danh' });
});

router.get('/:id/events', requireConferenceScanner, async (req: Request, res: Response) => {
  const limit = Number(req.query.limit || 150);
  res.json({ success: true, data: await ConferenceService.listEvents(String(req.params.id), limit) });
});

router.post('/:id/bind-rfid', requireConferenceScanner, async (req: Request, res: Response) => {
  const uid = typeof req.body?.uid === 'string' ? req.body.uid : '';
  const code = typeof req.body?.code === 'string' ? req.body.code : '';
  if (!uid.trim() || !code.trim()) {
    res.status(400).json({ success: false, message: 'Cần nhập UID thẻ NFC và Mã CB / MSSV' });
    return;
  }
  try {
    const result = await ConferenceService.bindRfidAndCheckIn(String(req.params.id), uid, code, {
      actorId: req.admin?.id || null,
      deviceId: req.device?.id || null,
      canUpdateRfid: req.admin ? !req.admin.isDelegatedStudent : Boolean(req.device?.canUpdateRfid),
      addIfMissing: Boolean(req.body?.addIfMissing),
    });
    res.json(result);
  } catch (err: any) {
    if (err?.httpStatus) return handleKnownError(res, err);
    throw err;
  }
});

router.post('/:id/scan/nfc', requireScopedAccountOrDevice, requirePermissionOrDevice('canManageAttendance'), async (req: Request, res: Response) => {
  const body = scanSchema(req.body);
  if (!body.uid || body.uid.length > 64) {
    res.status(400).json({ success: false, status: 'INVALID_UID', message: 'UID NFC không hợp lệ' });
    return;
  }
  const result = await ConferenceService.scanNfc(String(req.params.id), body.uid, {
    requestId: body.requestId,
    platform: body.platform || req.device?.platform || 'WEB',
    deviceId: req.device?.id || body.deviceId || null,
    actorId: req.admin?.id || null,
    canUpdateRfid: req.admin ? !req.admin.isDelegatedStudent : Boolean(req.device?.canUpdateRfid),
  });
  const httpCode = result.success
    ? 200
    : ['CONFERENCE_NOT_FOUND', 'CONFERENCE_CLOSED', 'INVALID_UID'].includes(result.status)
    ? 400
    : 404;
  res.status(httpCode).json({
    ...result,
    message:
      result.message ||
      (result.status === 'RECORDED'
        ? 'Điểm danh Hội nghị thành công'
        : result.status === 'DUPLICATE'
        ? 'Đại biểu này đã điểm danh trước đó'
        : 'Không thể điểm danh Hội nghị'),
  });
});

router.post('/:id/scan/code', requireScopedAccountOrDevice, requirePermissionOrDevice('canManageAttendance'), async (req: Request, res: Response) => {
  const rawInput = typeof req.body?.code === 'string' ? req.body.code : typeof req.body?.qr === 'string' ? req.body.qr : '';
  const mode = typeof req.body?.qr === 'string' ? 'QR' : 'CODE';
  if (!rawInput.trim() || rawInput.length > 1024) {
    res.status(400).json({ success: false, status: 'INVALID_INPUT', message: 'Vui lòng nhập mã CBNV / MSSV hoặc quét QR' });
    return;
  }
  const result = await ConferenceService.scanCodeOrQr(String(req.params.id), rawInput, {
    requestId: typeof req.body?.requestId === 'string' ? req.body.requestId : undefined,
    mode,
    deviceId: req.device?.id || null,
    actorId: req.admin?.id || null,
  });
  const httpCode = result.success
    ? 200
    : ['CONFERENCE_NOT_FOUND', 'CONFERENCE_CLOSED', 'INVALID_INPUT'].includes(result.status)
    ? 400
    : 404;
  res.status(httpCode).json(result);
});

router.post('/:id/scan/auto', requireScopedAccountOrDevice, requirePermissionOrDevice('canManageAttendance'), async (req: Request, res: Response) => {
  const rawInput = typeof req.body?.input === 'string' ? req.body.input : '';
  if (!rawInput.trim() || rawInput.length > 2048) {
    res.status(400).json({ success: false, status: 'INVALID_INPUT', message: 'Vui lòng quét thẻ NFC, mã QR hoặc nhập mã đại biểu' });
    return;
  }
  const result = await ConferenceService.scanAuto(String(req.params.id), rawInput, {
    requestId: typeof req.body?.requestId === 'string' ? req.body.requestId : undefined,
    platform: typeof req.body?.platform === 'string' ? req.body.platform : req.device?.platform || 'WEB',
    deviceId: req.device?.id || null,
    actorId: req.admin?.id || null,
    canUpdateRfid: req.admin ? !req.admin.isDelegatedStudent : Boolean(req.device?.canUpdateRfid),
  });
  const httpCode = result.success
    ? 200
    : ['CONFERENCE_NOT_FOUND', 'CONFERENCE_CLOSED', 'INVALID_INPUT', 'INVALID_UID'].includes(result.status)
    ? 400
    : 404;
  res.status(httpCode).json(result);
});

router.get('/:id/export.csv', requireConferenceManager, async (req: Request, res: Response) => {
  const buffer = await ConferenceService.exportCsv(String(req.params.id));
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="conference-${req.params.id}.csv"`);
  res.send(buffer);
});

router.get('/:id/export.xlsx', requireConferenceScanner, async (req: Request, res: Response) => {
  const buffer = await ConferenceService.exportExcel(String(req.params.id));
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="hoi-nghi-${req.params.id}.xlsx"`);
  res.send(buffer);
});

export default router;
