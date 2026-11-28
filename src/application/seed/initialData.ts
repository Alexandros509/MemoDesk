import type { Memo, SavedLayoutPreset, Workspace } from '@/domain/models/types';
import { extractPlainText } from '@/domain/services/memoLifecycle';
import { applyBuiltInPreset, extractSkeleton } from '@/domain/services/splitTree';
import {
  asDeviceId,
  asLayoutPresetId,
  asMemoId,
  asRevision,
  asWorkspaceId,
  type DeviceId,
} from '@/domain/value-objects/ids';

export function createSeedData(deviceId: DeviceId = asDeviceId('pc-local')): {
  memos: Memo[];
  workspaces: Workspace[];
  savedLayouts: SavedLayoutPreset[];
} {
  const now = Date.now();
  const wsWorkId = asWorkspaceId('ws-work');
  const wsIdeaId = asWorkspaceId('ws-idea');
  const wsPersonalId = asWorkspaceId('ws-personal');

  const m1Id = asMemoId('memo-seed-1');
  const m2Id = asMemoId('memo-seed-2');
  const m3Id = asMemoId('memo-seed-3');
  const m4Id = asMemoId('memo-seed-4');
  const m5Id = asMemoId('memo-seed-5');
  const m6Id = asMemoId('memo-seed-6');
  const m7Id = asMemoId('memo-seed-7');
  const m8Id = asMemoId('memo-seed-8');

  const makeMemo = (
    id: ReturnType<typeof asMemoId>,
    title: string,
    contentMd: string,
    color: Memo['color'],
    tags: string[],
    status: Memo['status'],
    originWorkspaceId: ReturnType<typeof asWorkspaceId>,
    offsetMin: number,
    deletedAt: number | null = null,
  ): Memo => ({
    id,
    title,
    contentMd,
    plainText: extractPlainText(contentMd),
    color,
    tags,
    status,
    revision: asRevision(1),
    createdAt: now - offsetMin * 60_000,
    updatedAt: now - offsetMin * 60_000,
    deletedAt,
    originWorkspaceId,
    updatedByDevice: deviceId,
  });

  const memos: Memo[] = [
    makeMemo(
      m1Id,
      '오늘 바로 처리할 일',
      [
        '- [x] MemoDesk 기획·아키텍처 확정',
        '- [ ] 보드 위 원클릭 즉시 편집 테스트',
        '- [ ] 칸 경계선 드래그 리사이즈 확인',
        '',
        '### 사용 팁',
        '본문 어디든 **한 번만 클릭**하면 바로 커서가 들어가 수정됩니다. 타일 상단에 마우스를 올리면 분할·색상·확대·닫기 버튼이 나타납니다.',
      ].join('\n'),
      'butter',
      ['오늘', '우선'],
      'active',
      wsWorkId,
      2,
    ),
    makeMemo(
      m2Id,
      'MemoDesk 핵심 원칙',
      [
        '- **원클릭 즉시 편집**: 투클릭 진입 없이 스티커 메모처럼 바로 입력',
        '- **메모와 배치 분리**: 화면에서 `✕`로 닫아도 좌측 보관함에 그대로 유지',
        '- **테마 독립 색상**: 밝음/종이색/어둠 테마를 바꿔도 개별 카드 색상은 유지',
        '- **단축키**: `Ctrl+K` 커맨드 팔레트, `Ctrl+B` 굵게',
      ].join('\n'),
      'sky',
      ['가이드'],
      'active',
      wsWorkId,
      12,
    ),
    makeMemo(
      m3Id,
      '빠른 스크래치 패드',
      '갑자기 떠오른 메모, 명령어, 링크를 바로 적어두는 칸입니다.\n\n- 전역 호출 단축키: `Ctrl+Alt+M`',
      'default',
      ['스크래치'],
      'active',
      wsWorkId,
      25,
    ),
    makeMemo(
      m4Id,
      'v2 확장 아이디어',
      '- 이미지 붙여넣기 및 첨부 (Firebase Storage)\n- 자유 배치 화이트보드 모드 전환\n- 메모 간 `[[제목]]` 연결',
      'lavender',
      ['아이디어', 'v2'],
      'active',
      wsIdeaId,
      65,
    ),
    makeMemo(
      m5Id,
      'Android APK 연동 체크',
      '- [x] React + TS 단일 코드베이스 공유\n- [ ] Phase 2: Firebase 로그인 및 실시간 동기화\n- [ ] Phase 3: Capacitor 로컬 .apk 빌드',
      'mint',
      ['모바일', 'APK'],
      'active',
      wsIdeaId,
      48,
    ),
    makeMemo(
      m6Id,
      '개인 할 일 & 장보기',
      '- [ ] 원두 커피 500g\n- [x] USB-C 케이블 준비\n- [ ] 운동화 세탁 맡기기',
      'peach',
      ['생활'],
      'active',
      wsPersonalId,
      80,
    ),
    makeMemo(
      m7Id,
      '보관된 참고 메모',
      '자주 쓰지 않지만 남겨두고 싶은 메모는 **보관처리**해 보관됨 탭에 깔끔하게 모아둡니다.',
      'default',
      ['참고'],
      'archived',
      wsWorkId,
      540,
    ),
    makeMemo(
      m8Id,
      '삭제 복원 테스트 메모',
      '휴지통에 들어 있는 예시 메모입니다. 복원하면 내용·색상·작업공간 배치가 되살아납니다.',
      'peach',
      ['임시'],
      'trashed',
      wsWorkId,
      1200,
      now - 35 * 60_000,
    ),
  ];

  const workLayout = applyBuiltInPreset('1+2', [m1Id, m2Id, m3Id]);
  const ideaLayout = applyBuiltInPreset('2col', [m4Id, m5Id]);
  const personalLayout = applyBuiltInPreset('2col', [m6Id]);

  const workspaces: Workspace[] = [
    { id: wsWorkId, name: '업무', icon: 'briefcase', order: 0, layout: workLayout, updatedAt: now },
    { id: wsIdeaId, name: '아이디어', icon: 'lightbulb', order: 1, layout: ideaLayout, updatedAt: now },
    { id: wsPersonalId, name: '개인', icon: 'home', order: 2, layout: personalLayout, updatedAt: now },
  ];

  const savedLayouts: SavedLayoutPreset[] = [
    {
      id: asLayoutPresetId('preset-default-1plus2'),
      name: '기본 업무 3분할 (1+2)',
      skeleton: extractSkeleton(workLayout),
      createdAt: now,
    },
  ];

  return { memos, workspaces, savedLayouts };
}
