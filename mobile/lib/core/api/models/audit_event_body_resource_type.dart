// coverage:ignore-file
// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, unused_import, invalid_annotation_target, unnecessary_import

import 'package:freezed_annotation/freezed_annotation.dart';

@JsonEnum()
enum AuditEventBodyResourceType {
  @JsonValue('account')
  account('account'),
  @JsonValue('seller')
  seller('seller'),
  @JsonValue('order')
  order('order'),
  @JsonValue('offer_settings')
  offerSettings('offer_settings'),
  @JsonValue('order_settings')
  orderSettings('order_settings'),
  @JsonValue('email_settings')
  emailSettings('email_settings'),
  @JsonValue('promotion')
  promotion('promotion'),
  @JsonValue('report_key')
  reportKey('report_key'),

  /// Default value for all unparsed values, allows backward compatibility when adding new values on the backend.
  $unknown(null);

  const AuditEventBodyResourceType(this.json);

  factory AuditEventBodyResourceType.fromJson(String json) =>
      values.firstWhere((e) => e.json == json, orElse: () => $unknown);

  final String? json;

  @override
  String toString() => json?.toString() ?? super.toString();

  /// Returns all defined enum values excluding the $unknown value.
  static List<AuditEventBodyResourceType> get $valuesDefined =>
      values.where((value) => value != $unknown).toList();
}
