# esp32-cam-viewer

S3에 저장된 ESP32-CAM 촬영 사진을 보고 관리하는 웹 뷰어입니다.

**[사이트 열기](https://esp32-cam-viewer.vercel.app)**

## 구조

```
브라우저 → /api/images (Vercel 함수) → S3
```

AWS 키는 서버 함수에서만 사용합니다. 브라우저는 1시간 동안 유효한 사진 주소만 받습니다. 목록은 누구나 볼 수 있고, 삭제하려면 관리자 비밀번호가 필요합니다.

## 환경 변수

[.env.example](.env.example)을 참고해 Vercel 프로젝트에 설정합니다.

| 이름 | 설명 |
| --- | --- |
| `S3_REGION` | 버킷 리전 |
| `S3_BUCKET_NAME` | 버킷 이름 |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | 이 앱 전용 IAM 사용자의 키 |
| `ADMIN_PASSWORD` | 삭제할 때 입력하는 비밀번호. 비워 두면 삭제가 꺼집니다. |

`VITE_`로 시작하는 변수는 브라우저에 공개되므로 비밀값에 쓰지 마세요.

IAM 사용자에는 해당 버킷의 `s3:ListBucket`과 객체의 `s3:GetObject`, `s3:DeleteObject` 권한만 주면 됩니다.

## 개발

```bash
npm install
npx vercel dev   # 화면과 API를 함께 실행
npm test         # API 테스트
npm run lint
```
