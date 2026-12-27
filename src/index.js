
const AVAILABLE_DATES = [
  "2026-12-28",
  "2026-12-29",
  "2026-12-30",
  "2026-12-31",
  "2027-01-01",
  "2027-01-02"
];

const AVAILABLE_TIMES = [
  "19:00",
  "20:00",
  "21:00",
  "22:00",
  "23:00",
  "00:00",
  "01:00"
];

const SENDER = "Mert GDO <davetiyen@mail.mertgdo.shop>";

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function getTodayInTurkey() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());

  const values = Object.fromEntries(
    parts.map(part => [part.type, part.value])
  );

  return `${values.year}-${values.month}-${values.day}`;
}

function getMeetingDate(dateKey, time) {
  if (time !== "00:00" && time !== "01:00") {
    return dateKey;
  }

  const date = new Date(`${dateKey}T12:00:00+03:00`);
  date.setUTCDate(date.getUTCDate() + 1);

  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(date);
}

function formatDate(dateKey) {
  const date = new Date(`${dateKey}T12:00:00+03:00`);

  return new Intl.DateTimeFormat("tr-TR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/Istanbul"
  }).format(date);
}

async function sendEmail(apiKey, emailData) {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(emailData)
  });

  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    console.error("Resend error:", {
      status: response.status,
      result
    });

    throw new Error(
      result.message || "E-posta servisi gönderimi kabul etmedi."
    );
  }

  return result;
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Eski workers.dev adresini kalıcı olarak yeni domaine yönlendir.
    if (
      url.hostname === "mertmadlyinloveb.mertgokcedaglioglu.workers.dev"
    ) {
      url.hostname = "beste.mertgdo.shop";

      return Response.redirect(url.toString(), 308);
    }

    // API dışındaki istekleri statik siteye aktar.
    if (url.pathname !== "/api/book") {
      return env.ASSETS.fetch(request);
    }

    if (request.method !== "POST") {
      return jsonResponse(
        { error: "Bu adres yalnızca POST isteği kabul eder." },
        405
      );
    }

    // İstek kaynağını kontrol et.
    const origin = request.headers.get("Origin");

    if (origin) {
      try {
        if (new URL(origin).host !== url.host) {
          return jsonResponse(
            { error: "İstek kaynağı kabul edilmedi." },
            403
          );
        }
      } catch {
        return jsonResponse(
          { error: "Geçersiz istek kaynağı." },
          403
        );
      }
    }

    if (!request.headers.get("Content-Type")?.includes("application/json")) {
      return jsonResponse(
        { error: "Geçersiz içerik türü." },
        415
      );
    }

    let body;

    try {
      body = await request.json();
    } catch {
      return jsonResponse(
        { error: "Gönderilen bilgiler okunamadı." },
        400
      );
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return jsonResponse(
        { error: "Gönderilen bilgiler geçersiz." },
        400
      );
    }

    const recipientEmail =
      typeof body.recipientEmail === "string"
        ? body.recipientEmail.trim()
        : "";

    const selectedDate =
      typeof body.selectedDate === "string"
        ? body.selectedDate
        : "";

    const selectedTime =
      typeof body.selectedTime === "string"
        ? body.selectedTime
        : "";

    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (
      recipientEmail.length > 254 ||
      !emailPattern.test(recipientEmail)
    ) {
      return jsonResponse(
        { error: "Lütfen geçerli bir e-posta adresi gir." },
        400
      );
    }

    if (!AVAILABLE_DATES.includes(selectedDate)) {
      return jsonResponse(
        { error: "Seçilen tarih müsait değil." },
        400
      );
    }

    if (selectedDate < getTodayInTurkey()) {
      return jsonResponse(
        { error: "Geçmiş bir tarih seçilemez." },
        400
      );
    }

    if (!AVAILABLE_TIMES.includes(selectedTime)) {
      return jsonResponse(
        { error: "Seçilen saat müsait değil." },
        400
      );
    }

    // Gerekli Cloudflare değişkenlerini kontrol et.
    const hasResendApiKey = Boolean(env.RESEND_API_KEY);
    const hasOwnerEmail = Boolean(env.OWNER_EMAIL);

    if (!hasResendApiKey || !hasOwnerEmail) {
      console.error("BINDING DIAGNOSTICS:", {
        hasResendApiKey,
        hasOwnerEmail
      });

      return jsonResponse(
        { error: "E-posta sistemi henüz yapılandırılmamış." },
        500
      );
    }

    const meetingDate = getMeetingDate(
      selectedDate,
      selectedTime
    );

    const formattedDate = formatDate(meetingDate);
    const safeEmail = escapeHtml(recipientEmail);
    const safeDate = escapeHtml(formattedDate);
    const safeTime = escapeHtml(selectedTime);

    const invitationHtml = `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;padding:30px;color:#58758e;background:#f3f8fd;border-radius:18px;">
        <div style="background:white;padding:32px;border-radius:16px;">
          <h2 style="color:#3976a8;">Selamlar, saygıdeğer Beste Hanım, ❤️</h2>

          <p style="line-height:1.8;">
            Öncelikle davetime katılım sağladığınız için tüm içtenliğimle
            teşekkür ederim. Ne kadar mutlu olduğumu hayal bile edemezsiniz.
            Varlığınız gerçekten bir lütuf.
          </p>

          <p style="line-height:1.8;">
            Date sürecinde konuşacağımız topicler arasında; hava durumu,
            sizi ne kadar özlediğim, saçma ve anlamsız huylarımız,
            en sevdiğimiz abur cuburlar, belki bazı derin konular,
            ölümün çaresi ve tabii ki tiramisu tarifi yer alacaktır.
          </p>

          <div style="background:#e3f2fd;padding:20px;border-radius:12px;text-align:center;margin:25px 0;">
            <p style="margin:0;color:#3976a8;font-weight:bold;">
              Buluşma tarihimiz
            </p>
            <p style="font-size:20px;color:#3976a8;font-weight:bold;margin:10px 0;">
              ${safeDate}
            </p>
            <p style="font-size:18px;color:#3976a8;margin:0;">
              Saat ${safeTime}
            </p>
          </div>

          <p style="line-height:1.8;">
            Görüşeceğimiz tarihi sabırsızlıkla bekliyorum.
          </p>

          <p style="line-height:1.8;">
            Varlığınız bir lütuf. Her şeyi unutun, fakat kendinizi unutmayın.
            (Biraz da beni tabii...)
          </p>

          <p style="line-height:1.8;">
            Saygılarımla,<br><br>
            <strong>Mert Gökçedağlıoğlu</strong><br>
            (Romantik olan)
          </p>
        </div>
      </div>
    `;

    const notificationHtml = `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;padding:30px;color:#58758e;background:#f3f8fd;border-radius:18px;">
        <div style="background:white;padding:30px;border-radius:16px;">
          <h2 style="color:#3976a8;">Yeni bir davet kabul edildi! ❤️</h2>
          <p>Beste'nin davetiye formunu doldurduğunu bildirmek isterim.</p>
          <p><strong>E-posta:</strong> ${safeEmail}</p>
          <p><strong>Tarih:</strong> ${safeDate}</p>
          <p><strong>Saat:</strong> ${safeTime}</p>
          <p>Romantik operasyon başarıyla ilerliyor.</p>
        </div>
      </div>
    `;

    // Önce davetiyeyi gönder.
    let invitationResult;

    try {
      invitationResult = await sendEmail(env.RESEND_API_KEY, {
        from: SENDER,
        to: [recipientEmail],
        subject: "Katılımınız için teşekkürler, Beste Hanım ❤️",
        html: invitationHtml
      });
    } catch (error) {
      console.error("Invitation email failed:", error);

      return jsonResponse(
        { error: "Davetiyen gönderilemedi. Lütfen tekrar dene." },
        502
      );
    }

    // Davetiye gönderildiyse kullanıcıya bildirim gönder.
    try {
      await sendEmail(env.RESEND_API_KEY, {
        from: SENDER,
        to: [env.OWNER_EMAIL],
        subject: "Yeni davet kabul edildi ❤️",
        html: notificationHtml
      });
    } catch (error) {
      // Davetiye gönderildi. Bildirim hatası
      // davetiyenin başarılı gönderimini geçersiz kılmasın.
      console.error("Owner notification failed:", error);
    }

    return jsonResponse({
      success: true,
      message: "Davetiyen başarıyla gönderildi.",
      id: invitationResult.id
    });
  }
};
