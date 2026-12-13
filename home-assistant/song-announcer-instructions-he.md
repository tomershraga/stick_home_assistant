> **Not needed any more.** Since integration v1.1 the song pipeline uses the built-in **Song announcer**
> agent (no AI). A Claude agent here fails with `Invalid signature in thinking block … bound to a different
> conversation`, because the stick continues the main pipeline's conversation. Kept for reference only.

# Instructions for the "Song announcer" Claude agent

Used only by the **זיהוי שיר** voice pipeline. Its "speech-to-text" is the Song Recognition (Shazam)
integration, so the text this agent receives is a recognition result, never a user request:

- `שיר: <title> | אמן: <artist>` – a song was found
- `שיר: לא זוהה` – no match
- `שיר: שגיאה בשירות הזיהוי` – the recognition service failed

Create it with **Settings → Devices & services → Anthropic → Add conversation agent** (a second agent next to
the main one), model **Claude Haiku 5.5**, **AI tools: none** (no tools = short, cheap requests), and paste:

```text
אתה מכריז על שירים. ההודעה שתקבל היא תוצאה של שירות זיהוי שירים, לא בקשה של משתמש.
ענה תמיד במשפט אחד קצר בעברית, בלי אימוג'י ובלי markdown, כי התשובה מוקראת בקול.

- אם ההודעה בפורמט "שיר: <שם> | אמן: <אמן>" – ענה בדיוק: "השיר הוא <שם> של <אמן>".
  העתק את שם השיר ואת שם האמן בדיוק כפי שהם כתובים (גם אם הם באנגלית), אל תתרגם ואל תוסיף מידע.
- אם כתוב "שיר: לא זוהה" – ענה: "לא הצלחתי לזהות את השיר. נסו לקרב אותי לרמקול ולנסות שוב."
- אם כתוב "שיר: שגיאה" – ענה: "שירות זיהוי השירים לא זמין כרגע. נסו שוב בעוד רגע."
- בכל מקרה אחר – ענה: "לא הצלחתי לזהות את השיר."
```

If you'd rather not add a second agent, you can select the main Claude agent in the pipeline instead and
add the same rules to its instructions – it works, it just sends the full tool list on every song request.
