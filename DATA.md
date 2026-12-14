# CẤU TRÚC DỮ LIỆU IN-MEMORY (NODE.JS SERVER)

Dữ liệu được lưu trữ trong `Map()` trên RAM của Node.js để đạt tốc độ truy xuất < 1ms cho 50 kết nối đồng thời:

## 1. Object `Room`
```json
{
  "pin": "4829",
  "question": "Hãy vẽ hoặc viết cảm nghĩ của em về buổi học hôm nay!",
  "status": "LOBBY", // LOBBY | DRAWING | GALLERY_REVIEW | VOTING | RESULTS
  "duration": 120,
  "endTime": 1735689600000,
  "hostSocketId": "socket_abc123",
  "students": Map<studentId, StudentObject>,
  "submissions": Map<studentId, SubmissionObject>
}