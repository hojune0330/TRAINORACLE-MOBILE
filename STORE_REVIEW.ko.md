# TrainOracle 첫 심사 준비

대상은 iOS와 Android 통합 버전 1.0.0입니다. 앱 ID는 `io.trainoracle.app`입니다. 이 문서는 제출 초안입니다. 서명본, 실기기 검수 결과와 각 스토어의 접수 상태는 따로 확인합니다.

## 스토어 소개 문구

### 짧은 소개

훈련 계획과 일지를 한곳에서 관리하고, Garmin에서 새 운동을 가져오세요.

### 상세 설명

달릴 날짜와 목표에 맞춰 훈련 계획을 세우고, 운동을 마친 날 일지에 기록해 보세요.

Garmin을 사용한다면 계정에 로그인한 뒤 온라인 보관에 동의하고 Garmin을 연결해 주세요. 연결을 승인한 뒤 Garmin Connect에 새로 올라온 운동은 바로 일지에 저장하거나, 내용을 먼저 확인하고 저장할 수 있어요. 이미 올라온 운동은 파일로 가져올 수 있어요.

Garmin을 연결하지 않아도 이 기기에서 훈련 일지를 쓸 수 있어요.

COROS를 쓰면 최근 7일의 운동을 불러올 수 있어요. ‘새 운동을 일지에 저장’을 누르면 확인된 운동 요약이 계정 일지에 남아요. 새로고침만으로는 일지에 저장되지 않아요.

### 각 스토어에 추가할 문장

- iPhone은 Apple 건강의 달리기, Android는 Health Connect의 운동을 최근 30일까지 보여 줍니다.
- 계정에 로그인하고 온라인 보관을 켜면 고른 운동 한 건의 요약을 확인하고 계정 일지에 저장할 수 있어요.

## 심사 담당자용 안내 초안

1. 더보기에서 계정 화면을 열고 심사용 이메일과 비밀번호로 로그인해 주세요. 일지에는 심사용 기록만 사용해 주세요.
2. 계정의 ‘온라인 보관’에서 동의 상태를 확인한 뒤 더보기에서 ‘운동 가져오기’를 열어 주세요.
3. Garmin 연결을 시작하고 ‘받은 운동을 확인 후 저장’을 선택해 주세요. 가져오는 운동 범위를 확인한 뒤 ‘동의하고 Garmin 연결’을 눌러 주세요.
4. 외부 브라우저에서 심사용 Garmin 계정으로 데이터 공유를 허용하고 앱으로 돌아와 연결 상태를 확인해 주세요. 새 운동은 연결 이후 Garmin Connect에 올라온 시점부터 받을 수 있습니다.
5. 연결을 끝내려면 ‘Garmin 연결 해제’를 열어 확인란을 선택하고 ‘연결 해제 확인’을 눌러 주세요. 이미 저장한 일지는 남습니다. 계정 삭제는 계정 화면의 ‘계정 삭제 요청’에서 진행할 수 있습니다.

## 심사 접근 준비

- Apple과 Google에 각각 별도의 작동하는 TrainOracle 심사용 계정을 준비합니다. 신규 가입 제한, 일회용 인증 또는 운영자 개입 없이 로그인할 수 있는지 새 기기에서 확인합니다. 삭제 시험 뒤에도 다른 심사가 가능하도록 계정을 구분합니다.
- 실제 사용자와 선수의 자료를 쓰지 않습니다. 제공이 허용된 Garmin 시험 계정과 시험용 운동을 준비하고 새 운동 수신까지 확인합니다. 외부 승인을 직접 시험하기 어렵다면 심사자가 확인할 수 있는 연결 상태와 시험 기록을 별도 계정에 준비하고 제한을 밝힙니다. 접근이 불가능한 상태로 제출하지 않습니다.
- 로그인 정보는 각 콘솔의 비공개 심사 정보에만 입력합니다. Google 앱 액세스 안내는 콘솔에 맞게 영어로 제공합니다. 심사용 계정이 이미 연결돼 있다면 위 3번과 4번을 해당 계정의 실제 상태에 맞춰 고칩니다.
- 공개용 이미지에 실계정 이메일, 동선, 건강 기록, 토큰이 보이지 않는지 확인합니다. 앱 화면, 지원 연락처, 개인정보처리방침, 웹에서 계정 삭제를 요청할 수 있는 경로를 최종 서비스에서 확인합니다.
- [Apple 심사 지침](https://developer.apple.com/app-store/review/guidelines/)과 [Google Play 심사 준비](https://support.google.com/googleplay/android-developer/answer/9859455)를 기준으로 접근 방법과 실제 시험 결과를 대조합니다.

## 통합판을 제출하기 전에

1. `integrated.yml`에서 PR의 모의 설정으로 양쪽 플랫폼을 빌드합니다. 모의 설정은 심사에 사용할 수 없습니다.
2. 운영 환경에서 두 앱 출처의 일지와 COROS 요청, 비밀번호 로그인, 이메일 인증 및 재설정 후 복귀를 확인합니다. 계정 확인과 운동 보관 동의는 따로 진행합니다.
3. 승인 후 main에서 사용하지 않은 빌드 번호로 실행합니다. Android의 서명 전 AAB는 체크섬과 패키지를 확인한 뒤 등록된 업로드 키로 서명하고 검증합니다. iOS는 TestFlight 업로드를 선택했을 때만 배포용으로 서명합니다.
4. 실제 기기에서 Apple 건강은 달리기를, Health Connect는 운동 세션을 읽습니다. 사용자가 요청할 때만 권한을 요청하고 거부나 철회 후에도 일지를 쓸 수 있어야 합니다. 최근 30일 중 최대 100건의 목록은 기기에만 표시하고 한 건을 고른 뒤 저장에 동의한 경우에만 요약을 계정에 보냅니다. 취소, 계정 전환, 중복 저장, 일지 재조회를 확인합니다.
5. 실제 설치본에서 새 로그인, 가민 외부 동의 후 앱 복귀, 운동 하나 수신과 일지 재조회, 중복 방지, 코로스 수동 조회, 연결 해제, 계정 삭제 요청을 확인합니다. 심사 전 스토어의 건강 기능 신고와 자료 수집 항목을 최종 확인합니다.

### Google Play 앱 액세스 안내 초안

Go to More, open Account and sign in with the review credentials supplied privately. Enable online storage and open watch connections. Garmin requires external authorization. COROS shows recent workouts on request. For device exercise history, open Health Connect or Apple Health and allow read access. Viewing stays local. Select one workout and confirm to save its date, type, duration and optional Apple distance to the account journal. Cancel to skip saving.

## 별도 가민 전용 빌드의 기존 제출 절차

아래는 기기 건강 화면을 포함하지 않는 별도 빌드 경로입니다. 통합판에는 위 절차를 사용합니다.

1. 웹 운영본과 `release-config.json`의 `onlineOAuthSourceSha`를 대조합니다. README에 적힌 공개 클라이언트 설정과 승인 상태를 GitHub에 반영합니다. 서버 키는 앱에 넣지 않습니다.
2. 전용 환경 `android-internal`과 `ios-testflight`에 main 브랜치 제한과 승인자를 설정합니다. 각 스토어에서 4와 이미 쓴 번호보다 큰 빌드 번호를 선택합니다.
3. `mobile-candidate.yml`의 `online_oauth_smoke`를 켜고 두 플랫폼을 검사합니다. 시험용 설정이므로 실제 계정 연결은 이후 서명본에서 확인합니다.
4. Android는 `android-internal.yml`에 `version_code`를 입력합니다. 등록된 업로드 키의 환경 비밀값은 `ANDROID_UPLOAD_KEYSTORE_BASE64`, `ANDROID_UPLOAD_STORE_PASSWORD`, `ANDROID_UPLOAD_ALIAS`, `ANDROID_UPLOAD_KEY_PASSWORD`입니다. 환경 변수 `ANDROID_UPLOAD_CERT_SHA256`은 업로드 인증서의 지문을 구분자 없이 소문자 64자리로 입력합니다. 산출물 전용 비밀값 `ANDROID_ARTIFACT_PASSPHRASE`는 키 암호와 다른 임의의 32자 이상으로 준비합니다.
5. 공개 저장소에 서명 전 AAB와 암호화된 서명본이 하루 동안 남습니다. 비공개 작업 공간에 `TrainOracle-Play-internal`로 시작하는 파일을 받아 압축을 풀고 아래 명령을 실행합니다. GPG 암호는 입력창에서만 입력합니다. 검증한 AAB를 Play 내부 테스트에 올리고 설치합니다. 워크플로에 Play 자동 업로드는 없습니다.

```sh
gpg --output TrainOracle.aab --decrypt TrainOracle.aab.gpg
sha256sum -c SHA256SUMS
```

6. iOS는 기존 API 자격 증명 세 개와 배포용 개인 키가 포함된 인증서, 일치하는 App Store 프로파일을 확인합니다. 환경 비밀값은 `IOS_DISTRIBUTION_P12_BASE64`, `IOS_DISTRIBUTION_P12_PASSWORD`, `IOS_APP_STORE_PROFILE_BASE64`입니다. API 키만으로 기존 인증서의 개인 키를 복구할 수 없습니다. `ios-testflight.yml`에서 `online_oauth`를 켜고 `online_build_number`를 입력합니다. 실행하면 TestFlight에 업로드됩니다. 기존 인증서를 사용하려면 `issue_online_certificate`를 끈 상태로 둡니다. 새 발급이 승인되고 한도가 확인된 경우에만 켭니다.
7. 서명본을 실제 iPhone과 Android 기기에 설치합니다. 한 기기에 한 버전만 두고 승인과 취소를 각각 앱 실행 중과 종료 상태에서 확인합니다. 브라우저 복귀 후 계정과 연결 상태, 새 운동 한 건 수신, 재방문 시 중복 여부, 저장 선택, 해제, 계정 삭제 절차를 확인합니다. 결과에는 빌드 번호와 기종, OS, 통과 여부만 남깁니다.
8. [Apple 개인정보 수집 항목](https://developer.apple.com/documentation/bundleresources/app-privacy-configuration/nsprivacycollecteddatatypes/nsprivacycollecteddatatype)과 Google 데이터 보안, 건강 관련 신고를 실제 전송 내역에 맞춥니다. 온라인 iOS 매니페스트에는 이메일, 계정 ID, 생년월일 등 기타 자료, 운동, 건강, 정밀 위치, 사용자 작성 내용을 반영했습니다. 선택 동의와 실제 서버 보관 범위를 재확인합니다. 이 빌드는 HealthKit과 Health Connect 권한을 요청하지 않습니다.
9. 테스트 설치와 계정 검수 후 각 콘솔에서 최종 빌드, 실제 스크린샷, 약관과 연락처를 확인합니다. 심사 제출 후 각 콘솔의 접수 상태와 시각을 기록합니다. TestFlight 업로드와 Play 내부 테스트만으로 심사 접수를 확인할 수 없습니다.
