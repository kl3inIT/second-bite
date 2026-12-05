// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'report_key_body.dart';

// **************************************************************************
// JsonSerializableGenerator
// **************************************************************************

_ReportKeyBody _$ReportKeyBodyFromJson(Map<String, dynamic> json) =>
    _ReportKeyBody(
      createdAt: DateTime.parse(json['createdAt'] as String),
      createdBy: json['createdBy'] as String,
      id: json['id'] as String,
      name: json['name'] as String,
      prefix: json['prefix'] as String,
      lastUsedAt: json['lastUsedAt'] == null
          ? null
          : DateTime.parse(json['lastUsedAt'] as String),
      revokedAt: json['revokedAt'] == null
          ? null
          : DateTime.parse(json['revokedAt'] as String),
    );

Map<String, dynamic> _$ReportKeyBodyToJson(_ReportKeyBody instance) =>
    <String, dynamic>{
      'createdAt': instance.createdAt.toIso8601String(),
      'createdBy': instance.createdBy,
      'id': instance.id,
      'name': instance.name,
      'prefix': instance.prefix,
      'lastUsedAt': instance.lastUsedAt?.toIso8601String(),
      'revokedAt': instance.revokedAt?.toIso8601String(),
    };
