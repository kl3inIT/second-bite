// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'audit_event_body.dart';

// **************************************************************************
// JsonSerializableGenerator
// **************************************************************************

_AuditEventBody _$AuditEventBodyFromJson(Map<String, dynamic> json) =>
    _AuditEventBody(
      action: AuditEventBodyAction.fromJson(json['action'] as String),
      details: AuditDetailsBody.fromJson(
        json['details'] as Map<String, dynamic>,
      ),
      id: json['id'] as String,
      occurredAt: DateTime.parse(json['occurredAt'] as String),
      resourceId: json['resourceId'] as String,
      resourceType: AuditEventBodyResourceType.fromJson(
        json['resourceType'] as String,
      ),
      actorId: json['actorId'] as String?,
      actorLabel: json['actorLabel'] as String?,
      resourceLabel: json['resourceLabel'] as String?,
    );

Map<String, dynamic> _$AuditEventBodyToJson(
  _AuditEventBody instance,
) => <String, dynamic>{
  'action': _$AuditEventBodyActionEnumMap[instance.action]!,
  'details': instance.details,
  'id': instance.id,
  'occurredAt': instance.occurredAt.toIso8601String(),
  'resourceId': instance.resourceId,
  'resourceType': _$AuditEventBodyResourceTypeEnumMap[instance.resourceType]!,
  'actorId': instance.actorId,
  'actorLabel': instance.actorLabel,
  'resourceLabel': instance.resourceLabel,
};

const _$AuditEventBodyActionEnumMap = {
  AuditEventBodyAction.undefined0: 'offer_settings.change',
  AuditEventBodyAction.undefined1: 'order_settings.change',
  AuditEventBodyAction.undefined2: 'email_settings.change',
  AuditEventBodyAction.undefined3: 'admin.grant',
  AuditEventBodyAction.undefined4: 'admin.revoke',
  AuditEventBodyAction.undefined5: 'report_key.create',
  AuditEventBodyAction.undefined6: 'report_key.revoke',
  AuditEventBodyAction.undefined7: 'seller.approve',
  AuditEventBodyAction.undefined8: 'seller.reject',
  AuditEventBodyAction.undefined9: 'seller.block',
  AuditEventBodyAction.undefined10: 'seller.unblock',
  AuditEventBodyAction.undefined11: 'seller.delete',
  AuditEventBodyAction.undefined12: 'seller.restore',
  AuditEventBodyAction.undefined13: 'seller.change_owner',
  AuditEventBodyAction.undefined14: 'review.hide',
  AuditEventBodyAction.undefined15: 'review.show',
  AuditEventBodyAction.undefined16: 'promotion.create',
  AuditEventBodyAction.undefined17: 'promotion.change',
  AuditEventBodyAction.undefined18: 'seller.mark_payout',
  AuditEventBodyAction.$unknown: r'$unknown',
};

const _$AuditEventBodyResourceTypeEnumMap = {
  AuditEventBodyResourceType.account: 'account',
  AuditEventBodyResourceType.seller: 'seller',
  AuditEventBodyResourceType.order: 'order',
  AuditEventBodyResourceType.offerSettings: 'offer_settings',
  AuditEventBodyResourceType.orderSettings: 'order_settings',
  AuditEventBodyResourceType.emailSettings: 'email_settings',
  AuditEventBodyResourceType.promotion: 'promotion',
  AuditEventBodyResourceType.reportKey: 'report_key',
  AuditEventBodyResourceType.$unknown: r'$unknown',
};
