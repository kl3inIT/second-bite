// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'created_report_key_output_body.dart';

// **************************************************************************
// JsonSerializableGenerator
// **************************************************************************

_CreatedReportKeyOutputBody _$CreatedReportKeyOutputBodyFromJson(
  Map<String, dynamic> json,
) => _CreatedReportKeyOutputBody(
  key: json['key'] as String,
  reportKey: ReportKeyBody.fromJson(json['reportKey'] as Map<String, dynamic>),
);

Map<String, dynamic> _$CreatedReportKeyOutputBodyToJson(
  _CreatedReportKeyOutputBody instance,
) => <String, dynamic>{'key': instance.key, 'reportKey': instance.reportKey};
