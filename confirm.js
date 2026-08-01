// /api/confirm — 토스페이먼츠 결제 승인 (서버 검증)
// 프론트에서 결제 성공 리다이렉트를 받으면 이 API가 토스 서버에 최종 승인을 요청합니다.
// 이 단계가 없으면 실제로 돈이 빠져나가지 않고, 누구나 URL 조작으로 리포트를 열 수 있습니다.
//
// 환경변수 설정 (Vercel 대시보드 → Settings → Environment Variables):
//   TOSS_SECRET_KEY = 시크릿 키 (테스트: test_gsk_..., 라이브: live_gsk_...)
//   절대로 시크릿 키를 프론트엔드 코드나 GitHub 공개 저장소에 넣지 마세요.

const EXPECTED_AMOUNT = 3900; // 판매 가격. 프론트와 반드시 일치해야 함

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  const { paymentKey, orderId, amount } = req.body || {};
  if (!paymentKey || !orderId || !amount) {
    return res.status(400).json({ message: '필수 파라미터 누락' });
  }

  // 금액 위변조 방지: 서버가 아는 가격과 다르면 승인 거부
  if (Number(amount) !== EXPECTED_AMOUNT) {
    return res.status(400).json({ message: '결제 금액이 올바르지 않습니다' });
  }

  const secretKey = process.env.TOSS_SECRET_KEY
    || 'test_gsk_docs_OaPz8L5KdmQXkzRz3y47BMw6'; // 토스 공용 테스트 키 (라이브 전 반드시 교체)

  try {
    const tossRes = await fetch('https://api.tosspayments.com/v1/payments/confirm', {
      method: 'POST',
      headers: {
        Authorization: 'Basic ' + Buffer.from(secretKey + ':').toString('base64'),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ paymentKey, orderId, amount: EXPECTED_AMOUNT }),
    });

    const data = await tossRes.json();

    if (!tossRes.ok) {
      // 승인 실패 (잔액부족, 한도초과, 위변조 등)
      return res.status(tossRes.status).json({
        message: data.message || '결제 승인에 실패했습니다',
        code: data.code,
      });
    }

    // TODO(운영 시): 여기서 orderId·paymentKey를 DB(Vercel KV, Supabase 등)에 저장하면
    // 환불 처리, 매출 집계, 재열람 기능을 만들 수 있습니다.

    return res.status(200).json({
      status: data.status, // 'DONE'이면 결제 완료
      orderId: data.orderId,
      approvedAt: data.approvedAt,
      method: data.method,
    });
  } catch (e) {
    return res.status(500).json({ message: '서버 오류 — 잠시 후 다시 시도해주세요' });
  }
}
