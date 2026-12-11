-- FocoFlow · 0005 · Tipo de notificação do Radar (arquivo próprio: novo valor de enum
-- não pode ser usado na mesma transação em que é criado)
alter type public.notification_type add value if not exists 'radar_digest';
