use std::sync::atomic::{AtomicBool, Ordering};
static EN: AtomicBool = AtomicBool::new(false);
pub fn set(value: &serde_json::Value) {
    EN.store(value["language"] == "en", Ordering::Relaxed);
}
pub fn text<'a>(ru: &'a str, en: &'a str) -> &'a str {
    if EN.load(Ordering::Relaxed) { en } else { ru }
}

// Only static HTML templates pass here, before names or user content are inserted.
pub fn page(template: &str) -> String {
    if !EN.load(Ordering::Relaxed) { return template.to_owned() }
    let mut html = template.replace("lang=\"ru\"", "lang=\"en\"");
    for (ru,en) in [
        ("Введите 4-значный PIN с острова","Enter the 4-digit PIN from the island"),
        ("PIN не передаётся в URL — авторизация через заголовок.","The PIN is sent in a header, never in the URL."),
        ("PIN с острова","Island PIN"),("Войти","Connect"),("Экран ПК · тап = клик","PC screen · tap to click"),
        ("Ожидание экрана ПК…","Waiting for PC screen…"),("Текст для ПК","Text for PC"),
        ("Ввести текст на ПК…","Type on PC…"),("Ввод","Send"),("Предыдущий трек","Previous track"),
        ("Пуск или пауза","Play or pause"),("Следующий трек","Next track"),("Переключить звук","Toggle sound"),
        ("Громкость","Volume"),("Не спать","Stay awake"),("Экран","Display"),("Блок","Lock"),("Спать","Sleep"),
        ("Неверный PIN","Incorrect PIN"),("Нет связи","Connection lost"),
        ("Лови!","Catch!"),("Передача с островом","Island transfer"),("Подключено к","Connected to"),
        ("по Wi-Fi","over Wi-Fi"),("На компьютер","To computer"),("Фото, видео или файлы","Photos, videos or files"),
        ("Нажмите или перетащите сюда","Tap or drop here"),("Текст или ссылка для буфера обмена ПК…","Text or link for the PC clipboard…"),
        ("Отправить текст на ПК","Send text to PC"),("С компьютера","From computer"),
        ("Пока ничего не отправлено с ПК","Nothing sent from the PC yet"),("Отправка","Sending"),
        ("Отправлено на ПК","Sent to PC"),("Отправлено","Sent"),("Текст скопирован на ПК","Text copied to PC"),
        ("Копировать","Copy"),("Скачано","Downloaded"),("Скачать","Download"),("Текст","Text"),(" КБ"," KB"),(" МБ"," MB"),(" Б"," B"),
    ] { html = html.replace(ru,en); }
    html
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn mobile_language_switch() {
        let template = "<html lang=\"ru\">Громкость · Не спать</html>";
        set(&serde_json::json!({"language":"en"}));
        assert_eq!(page(template),"<html lang=\"en\">Volume · Stay awake</html>");
        set(&serde_json::json!({"language":"ru"}));
        assert_eq!(page(template),template);
    }
}
