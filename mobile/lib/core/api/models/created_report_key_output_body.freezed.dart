// GENERATED CODE - DO NOT MODIFY BY HAND
// coverage:ignore-file
// ignore_for_file: type=lint, type=warning, deprecated_member_use, deprecated_member_use_from_same_package
// ignore_for_file: unused_element, deprecated_member_use, deprecated_member_use_from_same_package, use_function_type_syntax_for_parameters, unnecessary_const, avoid_init_to_null, invalid_override_different_default_values_named, prefer_expression_function_bodies, annotate_overrides, invalid_annotation_target, unnecessary_question_mark

part of 'created_report_key_output_body.dart';

// **************************************************************************
// FreezedGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// dart format off
T _$identity<T>(T value) => value;

/// @nodoc
mixin _$CreatedReportKeyOutputBody {

/// The key, sent as Authorization: Bearer; shown only here, as only its SHA-256 is kept
 String get key; ReportKeyBody get reportKey;
/// Create a copy of CreatedReportKeyOutputBody
/// with the given fields replaced by the non-null parameter values.
@JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
$CreatedReportKeyOutputBodyCopyWith<CreatedReportKeyOutputBody> get copyWith => _$CreatedReportKeyOutputBodyCopyWithImpl<CreatedReportKeyOutputBody>(this as CreatedReportKeyOutputBody, _$identity);

  /// Serializes this CreatedReportKeyOutputBody to a JSON map.
  Map<String, dynamic> toJson();


@override
bool operator ==(Object other) {
  final _this = this as CreatedReportKeyOutputBody;
  return identical(this, other) || (other.runtimeType == runtimeType&&other is CreatedReportKeyOutputBody&&(identical(other.key, _this.key) || other.key == _this.key)&&(identical(other.reportKey, _this.reportKey) || other.reportKey == _this.reportKey));
}

@JsonKey(includeFromJson: false, includeToJson: false)
@override
int get hashCode {
  final _this = this as CreatedReportKeyOutputBody;
  return Object.hash(runtimeType,_this.key,_this.reportKey);
}

@override
String toString() {
  final _this = this as CreatedReportKeyOutputBody;
  return 'CreatedReportKeyOutputBody(key: ${_this.key}, reportKey: ${_this.reportKey})';
}


}

/// @nodoc
abstract mixin class $CreatedReportKeyOutputBodyCopyWith<$Res>  {
  factory $CreatedReportKeyOutputBodyCopyWith(CreatedReportKeyOutputBody value, $Res Function(CreatedReportKeyOutputBody) _then) = _$CreatedReportKeyOutputBodyCopyWithImpl;
@useResult
$Res call({
 String key, ReportKeyBody reportKey
});


$ReportKeyBodyCopyWith<$Res> get reportKey;

}
/// @nodoc
class _$CreatedReportKeyOutputBodyCopyWithImpl<$Res>
    implements $CreatedReportKeyOutputBodyCopyWith<$Res> {
  _$CreatedReportKeyOutputBodyCopyWithImpl(this._self, this._then);

  final CreatedReportKeyOutputBody _self;
  final $Res Function(CreatedReportKeyOutputBody) _then;

/// Create a copy of CreatedReportKeyOutputBody
/// with the given fields replaced by the non-null parameter values.
@pragma('vm:prefer-inline') @override $Res call({Object? key = null,Object? reportKey = null,}) {
  return _then(CreatedReportKeyOutputBody(
key: null == key ? _self.key : key // ignore: cast_nullable_to_non_nullable
as String,reportKey: null == reportKey ? _self.reportKey : reportKey // ignore: cast_nullable_to_non_nullable
as ReportKeyBody,
  ));
}
/// Create a copy of CreatedReportKeyOutputBody
/// with the given fields replaced by the non-null parameter values.
@override
@pragma('vm:prefer-inline')
$ReportKeyBodyCopyWith<$Res> get reportKey {
  
  return $ReportKeyBodyCopyWith<$Res>(_self.reportKey, (value) {
    return _then(_self.copyWith(reportKey: value));
  });
}
}


/// Adds pattern-matching-related methods to [CreatedReportKeyOutputBody].
extension CreatedReportKeyOutputBodyPatterns on CreatedReportKeyOutputBody {
/// A variant of `map` that fallback to returning `orElse`.
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case final Subclass value:
///     return ...;
///   case _:
///     return orElse();
/// }
/// ```

@optionalTypeArgs TResult maybeMap<TResult extends Object?>(TResult Function( _CreatedReportKeyOutputBody value)?  $default,{required TResult orElse(),}){
final _that = this;
switch (_that) {
case _CreatedReportKeyOutputBody() when $default != null:
return $default(_that);case _:
  return orElse();

}
}
/// A `switch`-like method, using callbacks.
///
/// Callbacks receives the raw object, upcasted.
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case final Subclass value:
///     return ...;
///   case final Subclass2 value:
///     return ...;
/// }
/// ```

@optionalTypeArgs TResult map<TResult extends Object?>(TResult Function( _CreatedReportKeyOutputBody value)  $default,){
final _that = this;
switch (_that) {
case _CreatedReportKeyOutputBody():
return $default(_that);case _:
  throw StateError('Unexpected subclass');

}
}
/// A variant of `map` that fallback to returning `null`.
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case final Subclass value:
///     return ...;
///   case _:
///     return null;
/// }
/// ```

@optionalTypeArgs TResult? mapOrNull<TResult extends Object?>(TResult? Function( _CreatedReportKeyOutputBody value)?  $default,){
final _that = this;
switch (_that) {
case _CreatedReportKeyOutputBody() when $default != null:
return $default(_that);case _:
  return null;

}
}
/// A variant of `when` that fallback to an `orElse` callback.
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case Subclass(:final field):
///     return ...;
///   case _:
///     return orElse();
/// }
/// ```

@optionalTypeArgs TResult maybeWhen<TResult extends Object?>(TResult Function( String key,  ReportKeyBody reportKey)?  $default,{required TResult orElse(),}) {final _that = this;
switch (_that) {
case _CreatedReportKeyOutputBody() when $default != null:
return $default(_that.key,_that.reportKey);case _:
  return orElse();

}
}
/// A `switch`-like method, using callbacks.
///
/// As opposed to `map`, this offers destructuring.
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case Subclass(:final field):
///     return ...;
///   case Subclass2(:final field2):
///     return ...;
/// }
/// ```

@optionalTypeArgs TResult when<TResult extends Object?>(TResult Function( String key,  ReportKeyBody reportKey)  $default,) {final _that = this;
switch (_that) {
case _CreatedReportKeyOutputBody():
return $default(_that.key,_that.reportKey);case _:
  throw StateError('Unexpected subclass');

}
}
/// A variant of `when` that fallback to returning `null`
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case Subclass(:final field):
///     return ...;
///   case _:
///     return null;
/// }
/// ```

@optionalTypeArgs TResult? whenOrNull<TResult extends Object?>(TResult? Function( String key,  ReportKeyBody reportKey)?  $default,) {final _that = this;
switch (_that) {
case _CreatedReportKeyOutputBody() when $default != null:
return $default(_that.key,_that.reportKey);case _:
  return null;

}
}

}

/// @nodoc
@JsonSerializable()

class _CreatedReportKeyOutputBody implements CreatedReportKeyOutputBody {
  const _CreatedReportKeyOutputBody({required this.key, required this.reportKey});
  factory _CreatedReportKeyOutputBody.fromJson(Map<String, dynamic> json) => _$CreatedReportKeyOutputBodyFromJson(json);

/// The key, sent as Authorization: Bearer; shown only here, as only its SHA-256 is kept
@override final  String key;
@override final  ReportKeyBody reportKey;

/// Create a copy of CreatedReportKeyOutputBody
/// with the given fields replaced by the non-null parameter values.
@override @JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
_$CreatedReportKeyOutputBodyCopyWith<_CreatedReportKeyOutputBody> get copyWith => __$CreatedReportKeyOutputBodyCopyWithImpl<_CreatedReportKeyOutputBody>(this, _$identity);

@override
Map<String, dynamic> toJson() {
  return _$CreatedReportKeyOutputBodyToJson(this, );
}

@override
bool operator ==(Object other) {
    return identical(this, other) || (other.runtimeType == runtimeType&&other is _CreatedReportKeyOutputBody&&(identical(other.key, key) || other.key == key)&&(identical(other.reportKey, reportKey) || other.reportKey == reportKey));
}

@JsonKey(includeFromJson: false, includeToJson: false)
@override
int get hashCode {
    return Object.hash(runtimeType,key,reportKey);
}

@override
String toString() {
    return 'CreatedReportKeyOutputBody(key: $key, reportKey: $reportKey)';
}


}

/// @nodoc
abstract mixin class _$CreatedReportKeyOutputBodyCopyWith<$Res> implements $CreatedReportKeyOutputBodyCopyWith<$Res> {
  factory _$CreatedReportKeyOutputBodyCopyWith(_CreatedReportKeyOutputBody value, $Res Function(_CreatedReportKeyOutputBody) _then) = __$CreatedReportKeyOutputBodyCopyWithImpl;
@override @useResult
$Res call({
 String key, ReportKeyBody reportKey
});


@override $ReportKeyBodyCopyWith<$Res> get reportKey;

}
/// @nodoc
class __$CreatedReportKeyOutputBodyCopyWithImpl<$Res>
    implements _$CreatedReportKeyOutputBodyCopyWith<$Res> {
  __$CreatedReportKeyOutputBodyCopyWithImpl(this._self, this._then);

  final _CreatedReportKeyOutputBody _self;
  final $Res Function(_CreatedReportKeyOutputBody) _then;

/// Create a copy of CreatedReportKeyOutputBody
/// with the given fields replaced by the non-null parameter values.
@override @pragma('vm:prefer-inline') $Res call({Object? key = null,Object? reportKey = null,}) {
  return _then(_CreatedReportKeyOutputBody(
key: null == key ? _self.key : key // ignore: cast_nullable_to_non_nullable
as String,reportKey: null == reportKey ? _self.reportKey : reportKey // ignore: cast_nullable_to_non_nullable
as ReportKeyBody,
  ));
}

/// Create a copy of CreatedReportKeyOutputBody
/// with the given fields replaced by the non-null parameter values.
@override
@pragma('vm:prefer-inline')
$ReportKeyBodyCopyWith<$Res> get reportKey {
  
  return $ReportKeyBodyCopyWith<$Res>(_self.reportKey, (value) {
    return _then(_self.copyWith(reportKey: value));
  });
}
}

// dart format on
